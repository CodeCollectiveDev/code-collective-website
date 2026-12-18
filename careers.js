(() => {
  const apiBase = window.CC_API_BASE || '';
  const list = document.querySelector('#career-list');
  const detail = document.querySelector('#career-detail');
  if (!list) return;
  const escape = (value='') => String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const bodyText = (value='') => escape(value).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\n/g,'<br>');
  const imageUrl = (path='') => { try { return new URL(path, `${apiBase}/`).href; } catch { return ''; } };
  async function request(path, options={}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${apiBase}/api/public/${path}`, { ...options, signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('The careers service took too long to respond. Please try again.');
      if (error instanceof TypeError) throw new Error('Could not connect to the careers service. Check the API URL and CORS settings.');
      throw error;
    } finally { clearTimeout(timer); }
  }
  const params = new URLSearchParams(location.search);
  const slug = params.get('job');
  const showError = (error, target=list) => { target.innerHTML = `<p class="career-load-error">${escape(error.message)}</p>`; };

  async function renderList() {
    try {
      const jobs = await request('careers');
      list.innerHTML = jobs.length ? jobs.map(job => `<article class="career-card">${job.coverImage ? `<img class="career-cover" src="${escape(imageUrl(job.coverImage))}" alt="${escape(job.title)}" loading="lazy">` : ''}<div class="career-card-copy"><span class="content-meta">${escape(job.location)} · ${escape(job.employmentType)}${job.deadline ? ` · Apply by ${new Date(job.deadline).toLocaleDateString()}` : ''}</span><h2>${escape(job.title)}</h2><p>${escape(job.summary)}</p><a class="btn btn-primary" href="careers.html?job=${encodeURIComponent(job.slug)}">View role &amp; apply</a></div></article>`).join('') : '<p>There are no open roles right now. Check back soon.</p>';
    } catch (error) { showError(error); }
  }

  async function renderDetail() {
    list.hidden = true;
    detail.hidden = false;
    try {
      const job = await request(`careers/${encodeURIComponent(slug)}`);
      document.title = `${job.title} | Careers | Code Collective`;
      detail.innerHTML = `<a class="content-back" href="careers.html">← All opportunities</a>${job.coverImage ? `<img class="career-detail-cover" src="${escape(imageUrl(job.coverImage))}" alt="${escape(job.title)}">` : ''}<span class="content-meta">${escape(job.location)} · ${escape(job.employmentType)}</span><h1>${escape(job.title)}</h1><p>${escape(job.summary)}</p><h2>About the role</h2><div class="content-detail-body">${bodyText(job.description)}</div>${job.requirements ? `<div class="content-detail-body">${bodyText(job.requirements)}</div>` : ''}<form id="career-application-form" class="career-form"><h2>Apply for this role</h2><label>Full name<input name="fullName" autocomplete="name" placeholder="e.g. Thoko Banda" required maxlength="160"></label><label>Email<input name="email" type="email" autocomplete="email" placeholder="e.g. thoko@example.com" required maxlength="254"></label><label>Phone<input name="phone" type="tel" autocomplete="tel" placeholder="e.g. +265 991 234 567" maxlength="60"></label><label>Why do you want this role?<textarea name="coverLetter" rows="5" maxlength="10000" placeholder="Tell us what interests you about this role and what you would bring to the team." required></textarea></label><p class="application-file-hint">Provide either a PDF resume or a portfolio link. One is required.</p><label>Portfolio link<input name="portfolioUrl" type="url" placeholder="https://your-portfolio.example" maxlength="500"></label><label>Resume (PDF, max 8 MB)<input name="resume" type="file" accept="application/pdf,.pdf"></label><button class="btn btn-primary" type="submit">Send application</button><p id="career-application-message" role="status"></p></form>`;
      const form = document.querySelector('#career-application-form');
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const status = document.querySelector('#career-application-message');
        if (!form.elements.resume.files.length && !form.elements.portfolioUrl.value.trim()) { status.textContent = 'Add either a PDF resume or a portfolio link.'; return; }
        status.textContent = 'Sending…';
        try {
          const result = await request(`careers/${encodeURIComponent(job.slug)}/applications`, { method:'POST', body:new FormData(form) });
          form.reset();
          const dialog = document.createElement('div');
          dialog.className = 'application-success-overlay';
          dialog.innerHTML = `<section class="application-success" role="dialog" aria-modal="true" aria-labelledby="application-success-title"><button class="application-success-close" type="button" aria-label="Close confirmation">×</button><span class="application-success-mark" aria-hidden="true">✓</span><p class="section-eyebrow">Application sent</p><h2 id="application-success-title">You’re in the running!</h2><p>${escape(result.message || 'Your application has been received. Thank you for your interest.')}</p><button class="btn btn-primary application-success-done" type="button">Done</button></section>`;
          document.body.append(dialog);
          const close = () => { dialog.remove(); form.querySelector('input[name="fullName"]').focus(); };
          dialog.querySelectorAll('.application-success-close,.application-success-done').forEach(button => button.addEventListener('click', close));
          dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
          dialog.querySelector('.application-success-done').focus();
        } catch (error) { status.textContent = error.message; }
      });
    } catch (error) { showError(error, detail); }
  }
  if (slug && detail) renderDetail(); else renderList();
})();
