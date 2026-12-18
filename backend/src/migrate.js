import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pool } from './db.js';
const migrations = ['001_init.sql', '002_career_images.sql', '003_application_portfolio.sql', '004_optional_resume.sql', '005_application_status.sql'];
try {
  for (const migration of migrations) {
    const sql = await readFile(new URL(`../sql/${migration}`, import.meta.url), 'utf8');
    await pool.query(sql);
  }
  console.log('Database schema is ready.');
}
finally { await pool.end(); }
