import { hash } from 'bcryptjs';
import { createInterface } from 'node:readline/promises';
import { pool } from './db.js';
const rl = createInterface({ input: process.stdin, output: process.stdout });
try {
  const username = (await rl.question('Usuario: ')).trim();
  console.log('Ingresá una contraseña de al menos 12 caracteres (se verá en esta terminal).');
  const password = await rl.question('Contraseña: ');
  if (!username || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) throw new Error('Usuario requerido y contraseña de al menos 12 caracteres y hasta 72 bytes.');
  await pool.query('INSERT INTO admins (username,password_hash) VALUES ($1,$2)', [username, await hash(password, 12)]);
  console.log('Cuenta creada.');
} catch (e) { console.error(e); process.exitCode = 1; }
finally { rl.close(); await pool.end(); }
