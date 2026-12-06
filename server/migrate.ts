import { readFile } from 'node:fs/promises';
import { pool } from './db.js';
import { parseSchedule } from './domain.js';
const client = await pool.connect();
try {
  const sql = await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8');
  await client.query('START TRANSACTION');
  await client.query('CREATE TABLE IF NOT EXISTS migrations (name VARCHAR(191) PRIMARY KEY)');
  const done = await client.query('SELECT name FROM migrations WHERE name=?', ['001_initial']);
  if (!done.rowCount) {
    for (const statement of sql.split(';').map(value => value.trim()).filter(Boolean)) await client.query(statement);
    if (process.env.INITIAL_SCHEDULE) await client.query('UPDATE event SET scheduled_at=? WHERE id=1', [new Date(parseSchedule(process.env.INITIAL_SCHEDULE))]);
    await client.query('INSERT INTO migrations (name) VALUES (?)', ['001_initial']);
  }
  await client.query('COMMIT');
  console.log('Migraciones aplicadas.');
} catch (error) { await client.query('ROLLBACK'); console.error(error); process.exitCode = 1; }
finally { client.release(); await pool.end(); }
