# Code Collective content backend

Express and PostgreSQL API for careers, blog posts, projects, and job applications. The website and admin page use same-origin `/api` requests. Put the backend behind your VPS reverse proxy at `/api` and `/uploads`.

## VPS setup

1. Install Node.js 20+, Docker Engine with the Docker Compose plugin, Caddy, `rsync`, and `curl`. PostgreSQL runs in Docker; do not install a host PostgreSQL service for this setup.
2. Create a database and role, then copy `.env.example` to `.env` in this directory. Set `DATABASE_URL`, a unique `JWT_SECRET` of at least 32 characters, `ADMIN_ORIGIN` to the exact public origin (for example `https://codecollective.example`), and `COOKIE_SECURE=true` when using HTTPS. Set `TRUST_PROXY=true` when Express is behind your single Nginx proxy.
3. From `backend/`, install dependencies with `npm ci` (or `npm install` before committing the generated lock file), run `npm run db:migrate`, then create the first CMS user using `ADMIN_EMAIL=... ADMIN_PASSWORD='a-long-random-password' npm run admin:create`.
4. Run `npm start` under systemd or another process supervisor. Persist and back up `backend/uploads`; uploaded career CVs are stored under `uploads/private` and are never served publicly.
5. Serve the site root as usual. Configure Nginx to proxy `/api/` and `/uploads/` to the Node process. Keep `/uploads/private` outside the public web root.
6. Open `/admin.html` to manage content. Login is protected by an HttpOnly, SameSite=Strict session cookie.

Example Nginx locations:

```nginx
location /api/ { proxy_pass http://127.0.0.1:3000/api/; proxy_set_header Host $host; proxy_set_header X-Forwarded-Proto $scheme; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; }
location /uploads/ { proxy_pass http://127.0.0.1:3000/uploads/; }
```

If deploying API on another origin, set `window.CC_API_BASE` before `script.js` and set `ADMIN_ORIGIN` to the admin page origin. Prefer same-origin routing for the HttpOnly cookie.

## Routes

Public read endpoints: `GET /api/public/blogs[/:slug]`, `GET /api/public/projects[/:slug]`, `GET /api/public/careers[/:slug]`. Public applications use `POST /api/public/careers/:slug/applications` with multipart fields `fullName`, `email`, `phone`, `coverLetter`, and PDF `resume`.

Admin endpoints use the session cookie: `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/me`; each content type has list/create/update/delete routes under `/api/admin/{blogs,projects,careers}`. Images upload to `/api/admin/uploads` (JPEG, PNG, WebP, GIF; 5 MB maximum). Applications are listed at `/api/admin/applications`; their status can be changed at `PUT /api/admin/applications/:id/status`; resumes can only be downloaded by an authenticated admin. Status values are `new`, `reviewing`, `shortlisted`, `rejected`, and `hired`.

Career listings support a cover image uploaded from the CMS. The deploy migration adds this field to existing databases. Content status is `draft`/`published` for blogs and projects, and `draft`/`open`/`closed` for careers. Public endpoints return only published content/open vacancies. Slugs are stable public URLs.

## GitHub Actions deployment

`.github/workflows/deploy-vps.yml` builds the release archive on a GitHub-hosted Ubuntu runner and deploys it when code is pushed to `main`. You can also start it from **Actions → Build and deploy to VPS → Run workflow**. The VPS keeps `.env` and uploads in a shared directory; releases are switched using an atomic symlink, and the workflow checks `/api/health` after restart.

Create these **repository Actions secrets** under **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `VPS_HOST` | Your VPS public IP or hostname, without `https://` or a port. |
| `VPS_USER` | SSH deploy account, recommended `ccdeploy`. |
| `VPS_SSH_KEY` | The private OpenSSH key GitHub Actions will use. Add its public key to the deploy user’s `~/.ssh/authorized_keys`. |
| `VPS_KNOWN_HOSTS` | The verified host-key line for your VPS (see below). |
| `VPS_DEPLOY_PATH` | Absolute release root, recommended `/srv/code-collective`. |

Generate a dedicated deploy key locally with `ssh-keygen -t ed25519 -C github-code-collective-deploy -f code-collective-deploy`. Save its private key as `VPS_SSH_KEY`; install only the `.pub` file on the VPS. Get the host key line with `ssh-keyscan -H -t ed25519 YOUR_VPS_HOST`, verify its fingerprint against your VPS console/provider, then save the verified full line as `VPS_KNOWN_HOSTS`. Do not use an unverified host key.

### One-time VPS preparation

1. Create a restricted `ccdeploy` user and install its SSH public key. Install Node.js 20+ system-wide so `node` is available to non-interactive SSH sessions and systemd (an nvm-only install for an interactive shell is not enough), Docker Engine with the Docker Compose plugin, Caddy, `rsync`, and `curl`. Do not install host PostgreSQL for this setup. Confirm with `sudo -u ccdeploy node --version` and set `ExecStart` in the systemd unit to the path from `command -v node`.
2. Create `/srv/code-collective/{releases,shared/uploads/private,shared/uploads/public}` and make `ccdeploy` the owner. The account needs write access to this deployment tree and Docker access (add it to the `docker` group, then start a fresh SSH session).
3. Create `/srv/code-collective/shared/postgres.env` from `ops/postgres.env.example`, set a long random database password, and restrict it with `chmod 600`. The workflow starts PostgreSQL with `ops/postgres.compose.yml`; its named Docker volume persists database data across deployments and container recreation. Port 5432 is bound to localhost only.
4. Save the connection string, a random JWT secret (at least 32 characters), and the public site origin in `/srv/code-collective/shared/backend.env`. Use this format:

   ```dotenv
   NODE_ENV=production
   PORT=3000
   DATABASE_URL=postgres://cc_cms:URL_ENCODED_POSTGRES_PASSWORD@127.0.0.1:5432/cc_cms
   JWT_SECRET=YOUR_LONG_RANDOM_SECRET
   ADMIN_ORIGIN=https://your-real-domain.example
   COOKIE_SECURE=true
   TRUST_PROXY=true
   UPLOAD_DIR=/srv/code-collective/shared/uploads
   ```

   Keep this file readable only by the service account/root (`chmod 600`). These database and JWT values belong on the VPS, **not** in GitHub Actions secrets. Applications’ CVs are kept under the private uploads directory and are not exposed through Caddy.
5. Install `ops/code-collective-api.service` as `/etc/systemd/system/code-collective-api.service`. Before enabling it, set the `User`, `Group`, and paths in the unit to match your VPS. Allow the deploy account to restart only this service with a sudoers drop-in, for example `ccdeploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart code-collective-api.service` (confirm the `systemctl` path with `command -v systemctl`). Then run `sudo systemctl daemon-reload` and `sudo systemctl enable code-collective-api.service`.
6. Add an Nginx-free Caddy site using `ops/Caddyfile.example`: replace the sample domain, keep the static root at `/srv/code-collective/current`, and proxy `/api/*` and `/uploads/*` to `127.0.0.1:3000`. Validate/reload Caddy. DNS for the domain must point at the VPS and ports 80/443 must reach Caddy.
7. Push to `main` to deploy. On the first deploy, initialize the first administrator from the VPS after the release is active: `cd /srv/code-collective/current/backend` then run `ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='use-a-long-unique-password' npm run admin:create`. Open `/admin.html` to manage content.

The workflow does not store or transfer either VPS environment file, PostgreSQL data, private application documents, or uploaded media. Back up the PostgreSQL database and `/srv/code-collective/shared/uploads` on the VPS.
