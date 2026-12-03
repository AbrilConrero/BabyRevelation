import { readFile } from 'node:fs/promises';
import { pool } from './db.js';
import { parseSchedule } from './domain.js';
const client = await pool.connect();
try {
  const sql = await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8');
  await client.query('BEGIN');
  await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
  const done = await client.query('SELECT name FROM migrations WHERE name=$1', ['001_initial']);
  if (!done.rowCount) {
    await client.query(sql);
    if (process.env.INITIAL_SCHEDULE) await client.query('UPDATE event SET scheduled_at=$1 WHERE id=1', [parseSchedule(process.env.INITIAL_SCHEDULE)]);
    await client.query('INSERT INTO migrations (name) VALUES ($1)', ['001_initial']);
  }
  await client.query('COMMIT');
  console.log('Migraciones aplicadas.');
} catch (error) { await client.query('ROLLBACK'); console.error(error); process.exitCode = 1; }
finally { client.release(); await pool.end(); }
