import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises';
import { pool } from './db.js';

const app = express();
const port = Number(process.env.PORT || 3000);
const jwtSecret = process.env.JWT_SECRET;
const adminOrigin = process.env.ADMIN_ORIGIN;
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
const privateDir = path.join(uploadDir, 'private');
const publicDir = path.join(uploadDir, 'public');
if (!jwtSecret || jwtSecret.length < 32) throw new Error('JWT_SECRET must be set to a random secret of at least 32 characters.');
await Promise.all([mkdir(privateDir, { recursive: true }), mkdir(publicDir, { recursive: true })]);

app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
app.use(cors({ origin: adminOrigin || false, credentials: true, methods: ['GET','POST','PUT','DELETE','OPTIONS'], allowedHeaders: ['Content-Type'] }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(publicDir, { fallthrough: false, maxAge: '7d', dotfiles: 'deny' }));
app.use('/api/admin/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }));

const authCookie = 'cc_admin';
const secureCookie = process.env.COOKIE_SECURE !== 'false';
function requireAdmin(req, res, next) {
  const token = req.cookies[authCookie];
  if (!token) return res.status(401).json({ error: 'Sign in required.' });
  try { req.admin = jwt.verify(token, jwtSecret, { issuer: 'code-collective-cms' }); next(); }
  catch { res.clearCookie(authCookie); return res.status(401).json({ error: 'Your session expired. Sign in again.' }); }
}
function requireSameOrigin(req, res, next) {
  if (!adminOrigin || req.get('origin') !== adminOrigin) return res.status(403).json({ error: 'Request origin not allowed.' });
  next();
}
const clean = (v, max = 20000) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const slugify = (v) => clean(v, 180).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
const schemas = {
  blogs: { table: 'blog_posts', fields: { title:['title',180], slug:['slug',180], excerpt:['excerpt',600], body:['body',50000], coverImage:['cover_image',500], author:['author',120], status:['status',20] }, required:['title'], slugFrom:'title', statuses:['draft','published'] },
  projects: { table: 'projects', fields: { title:['title',180], slug:['slug',180], summary:['summary',700], body:['body',50000], coverImage:['cover_image',500], category:['category',120], technologies:['technologies',30], displayOrder:['display_order',null], status:['status',20] }, required:['title'], slugFrom:'title', statuses:['draft','published'] },
  careers: { table: 'careers', fields: { title:['title',180], slug:['slug',180], location:['location',160], employmentType:['employment_type',100], coverImage:['cover_image',500], summary:['summary',700], description:['description',30000], requirements:['requirements',30000], deadline:['deadline',20], status:['status',20] }, required:['title'], slugFrom:'title', statuses:['draft','open','closed'] },
};
function payloadFor(type, body, create = false) {
  const schema = schemas[type];
  const result = {};
  for (const [key, [column, max]] of Object.entries(schema.fields)) {
    if (!(key in body) && !(create && schema.required.includes(key))) continue;
    let value = body[key];
    if (key === 'technologies') value = Array.isArray(value) ? value.slice(0,30).map((x) => clean(x,80)).filter(Boolean) : clean(value,1200).split(',').map((x) => clean(x,80)).filter(Boolean);
    else if (key === 'displayOrder') value = Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : 0;
    else if (key === 'deadline' && (value === '' || value == null)) value = null;
    else value = clean(value, max);
    if (key === 'slug') value = slugify(value);
    result[column] = value;
  }
  if (create && schema.slugFrom && !result.slug) result.slug = slugify(body[schema.slugFrom]);
  if (result.status && !schema.statuses.includes(result.status)) throw new Error(`Status must be one of: ${schema.statuses.join(', ')}.`);
  if (create && !result.title) throw new Error('A title is required.');
  if (result.slug === '') throw new Error('A valid URL slug is required.');
  return result;
}
const aliases = { blog_posts: 'id,title,slug,excerpt,body,cover_image AS "coverImage",author,status,created_at AS "createdAt",updated_at AS "updatedAt",published_at AS "publishedAt"', projects:'id,title,slug,summary,body,cover_image AS "coverImage",category,technologies,display_order AS "displayOrder",status,created_at AS "createdAt",updated_at AS "updatedAt",published_at AS "publishedAt"', careers:'id,title,slug,location,employment_type AS "employmentType",cover_image AS "coverImage",summary,description,requirements,deadline,status,created_at AS "createdAt",updated_at AS "updatedAt",published_at AS "publishedAt"' };
const publicOrder = { blogs:'published_at DESC', projects:'display_order ASC,published_at DESC', careers:'published_at DESC' };

app.get('/api/health', (_req,res) => res.json({ ok:true }));
app.post('/api/admin/login', requireSameOrigin, async (req,res,next) => {
  try {
    const email = clean(req.body?.email,254).toLowerCase();
    const result = await pool.query('SELECT id,email,password_hash FROM admins WHERE email=$1', [email]);
    const admin = result.rows[0];
    if (!admin || !(await bcrypt.compare(String(req.body?.password || ''), admin.password_hash))) return res.status(401).json({ error:'Email or password is incorrect.' });
    const token = jwt.sign({ sub:String(admin.id), email:admin.email }, jwtSecret, { expiresIn:'8h', issuer:'code-collective-cms' });
    res.cookie(authCookie, token, { httpOnly:true, secure:secureCookie, sameSite:'strict', path:'/api', maxAge:8*60*60*1000 });
    res.json({ admin:{ email:admin.email } });
  } catch (error) { next(error); }
});
app.post('/api/admin/logout', requireSameOrigin, (_req,res) => { res.clearCookie(authCookie,{ httpOnly:true,secure:secureCookie,sameSite:'strict',path:'/api' }); res.json({ ok:true }); });
app.get('/api/admin/me', requireAdmin, (req,res) => res.json({ email:req.admin.email }));

for (const [plural, singular] of [['blogs','blog'],['projects','project'],['careers','career']]) {
  const table = schemas[plural].table;
  app.get(`/api/public/${plural}`, async (_req,res,next) => {
    try {
      const result = plural === 'careers'
        ? await pool.query(`SELECT ${aliases[table]} FROM ${table} WHERE status=$1 AND (deadline IS NULL OR deadline>=CURRENT_DATE) ORDER BY ${publicOrder[plural]}`, ['open'])
        : await pool.query(`SELECT ${aliases[table]} FROM ${table} WHERE status=$1 ORDER BY ${publicOrder[plural]}`, ['published']);
      res.json(result.rows);
    } catch(error) { next(error); }
  });
  app.get(`/api/public/${plural}/:slug`, async (req,res,next) => {
    try {
      const result = await pool.query(`SELECT ${aliases[table]} FROM ${table} WHERE slug=$1 AND status=$2${plural === 'careers' ? ' AND (deadline IS NULL OR deadline>=CURRENT_DATE)' : ''}`, [req.params.slug, plural === 'careers' ? 'open' : 'published']);
      if (!result.rowCount) return res.status(404).json({ error:`${singular} not found.` });
      res.json(result.rows[0]);
    } catch(error) { next(error); }
  });
  app.get(`/api/admin/${plural}`, requireAdmin, async (_req,res,next) => {
    try { const result=await pool.query(`SELECT ${aliases[table]} FROM ${table} ORDER BY updated_at DESC`); res.json(result.rows); }
    catch(error) { next(error); }
  });
  app.post(`/api/admin/${plural}`, requireSameOrigin, requireAdmin, async (req,res,next) => {
    try {
      const data=payloadFor(plural,req.body || {},true);
      if (data.status && data.status !== 'draft') data.published_at = new Date();
      const columns=Object.keys(data); const values=Object.values(data);
      const sets=columns.map((col,i)=>`${col}=$${i+1}`);
      sets.push("updated_at=NOW()");
      if (data.status && data.status !== 'draft') sets.push('published_at=COALESCE(published_at,NOW())');
      const result=await pool.query(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${values.map((_,i)=>`$${i+1}`).join(',')}) RETURNING ${aliases[table]}`,values);
      res.status(201).json(result.rows[0]);
    } catch(error) { next(error); }
  });
  app.put(`/api/admin/${plural}/:id`, requireSameOrigin, requireAdmin, async (req,res,next) => {
    try {
      const data=payloadFor(plural,req.body || {});
      const columns=Object.keys(data); if (!columns.length) return res.status(400).json({error:'No editable fields provided.'});
      const values=Object.values(data); const sets=columns.map((col,i)=>`${col}=$${i+1}`); sets.push('updated_at=NOW()');
      if (data.status && data.status !== 'draft') sets.push('published_at=COALESCE(published_at,NOW())');
      values.push(req.params.id);
      const result=await pool.query(`UPDATE ${table} SET ${sets.join(',')} WHERE id=$${values.length} RETURNING ${aliases[table]}`,values);
      if (!result.rowCount) return res.status(404).json({error:`${singular} not found.`});
      res.json(result.rows[0]);
    } catch(error) { next(error); }
  });
  app.delete(`/api/admin/${plural}/:id`, requireSameOrigin, requireAdmin, async (req,res,next) => {
    try { const result=await pool.query(`DELETE FROM ${table} WHERE id=$1 RETURNING id`,[req.params.id]); if (!result.rowCount) return res.status(404).json({error:`${singular} not found.`}); res.json({ok:true}); }
    catch(error) { next(error); }
  });
}

const memoryUpload = multer({ storage:multer.memoryStorage(), limits:{ fileSize:5*1024*1024, files:1 } });
app.post('/api/admin/uploads', requireSameOrigin, requireAdmin, memoryUpload.single('image'), async (req,res,next) => {
  try {
    if (!req.file) return res.status(400).json({error:'Choose an image to upload.'});
    const detected=await fileTypeFromBuffer(req.file.buffer);
    if (!detected || !['image/jpeg','image/png','image/webp','image/gif'].includes(detected.mime)) return res.status(415).json({error:'Upload a JPEG, PNG, WebP or GIF image.'});
    const filename=`${randomUUID()}.${detected.ext}`;
    await writeFile(path.join(publicDir,filename),req.file.buffer,{flag:'wx'});
    res.status(201).json({url:`/uploads/${filename}`});
  } catch(error) { next(error); }
});

const resumeUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:8*1024*1024,files:1}});
app.post('/api/public/careers/:slug/applications',rateLimit({windowMs:60*60*1000,limit:8,standardHeaders:'draft-7',legacyHeaders:false}),resumeUpload.single('resume'),async(req,res,next)=>{
  try {
    const {fullName,email,phone,coverLetter,portfolioUrl}=req.body || {};
    if (!clean(fullName,160) || !/^\S+@\S+\.\S+$/.test(clean(email,254))) return res.status(400).json({error:'Enter your name and a valid email address.'});
    const safePortfolio=clean(portfolioUrl,500);
    if (safePortfolio && !/^https?:\/\//i.test(safePortfolio)) return res.status(400).json({error:'Portfolio link must start with http:// or https://.'});
    if (!req.file && !safePortfolio) return res.status(400).json({error:'Add either a PDF resume or a portfolio link.'});
    let filename=null;
    if (req.file) {
      const type=await fileTypeFromBuffer(req.file.buffer);
      if (!type || type.mime!=='application/pdf') return res.status(415).json({error:'Resume must be a PDF file.'});
      filename=`${randomUUID()}.pdf`;
    }
    const career=await pool.query("SELECT id FROM careers WHERE slug=$1 AND status='open' AND (deadline IS NULL OR deadline>=CURRENT_DATE)",[req.params.slug]);
    if (!career.rowCount) return res.status(404).json({error:'This vacancy is no longer accepting applications.'});
    if (filename) await writeFile(path.join(privateDir,filename),req.file.buffer,{flag:'wx'});
    await pool.query('INSERT INTO career_applications(career_id,full_name,email,phone,cover_letter,portfolio_url,resume_path) VALUES($1,$2,$3,$4,$5,$6,$7)',[career.rows[0].id,clean(fullName,160),clean(email,254).toLowerCase(),clean(phone,60),clean(coverLetter,10000),safePortfolio,filename]);
    res.status(201).json({message:'Application received. Thank you for your interest.'});
  } catch(error) { next(error); }
});
app.get('/api/admin/applications',requireAdmin,async(_req,res,next)=>{
  try {const result=await pool.query('SELECT a.id,a.career_id AS "careerId",c.title AS "careerTitle",a.full_name AS "fullName",a.email,a.phone,a.cover_letter AS "coverLetter",a.portfolio_url AS "portfolioUrl",(a.resume_path IS NOT NULL) AS "hasResume",a.status,a.created_at AS "createdAt" FROM career_applications a JOIN careers c ON c.id=a.career_id ORDER BY a.created_at DESC');res.json(result.rows);}
  catch(error){next(error);}
});
app.put('/api/admin/applications/:id/status',requireSameOrigin,requireAdmin,async(req,res,next)=>{
  try { const allowed=['new','reviewing','shortlisted','rejected','hired']; const status=clean(req.body?.status,20); if(!allowed.includes(status))return res.status(400).json({error:'Choose a valid application status.'}); const result=await pool.query('UPDATE career_applications SET status=$1 WHERE id=$2 RETURNING id,status',[status,req.params.id]); if(!result.rowCount)return res.status(404).json({error:'Application not found.'}); res.json(result.rows[0]); }
  catch(error){next(error);}
});
app.get('/api/admin/applications/:id/resume',requireAdmin,async(req,res,next)=>{
  try {const result=await pool.query('SELECT resume_path FROM career_applications WHERE id=$1',[req.params.id]);if(!result.rowCount)return res.status(404).json({error:'Application not found.'});if(!result.rows[0].resume_path)return res.status(404).json({error:'This application has no uploaded resume.'});const data=await readFile(path.join(privateDir,result.rows[0].resume_path));res.type('application/pdf').set('Content-Disposition','attachment; filename="candidate-cv.pdf"').send(data);}
  catch(error){next(error);}
});
app.delete('/api/admin/applications/:id',requireSameOrigin,requireAdmin,async(req,res,next)=>{
  try {const result=await pool.query('DELETE FROM career_applications WHERE id=$1 RETURNING id',[req.params.id]);if(!result.rowCount)return res.status(404).json({error:'Application not found.'});res.json({ok:true});}
  catch(error){next(error);}
});

app.use((req,res)=>res.status(404).json({error:'Not found.'}));
app.use((error,req,res,_next)=>{
  if (error instanceof multer.MulterError) return res.status(400).json({error:error.code==='LIMIT_FILE_SIZE'?'File is too large.':error.message});
  if (error.code==='23505') return res.status(409).json({error:'That URL slug is already in use.'});
  if (error.message?.startsWith('Status must') || error.message==='A title is required.' || error.message==='A valid URL slug is required.') return res.status(400).json({error:error.message});
  console.error(error);res.status(500).json({error:'The server could not complete that request.'});
});
const server=app.listen(port,()=>console.log(`Code Collective API listening on ${port}`));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(async()=>{await pool.end();process.exit(0);}));
