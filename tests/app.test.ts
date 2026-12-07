import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDatabase, type Database } from '../server/db.js';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { createApp, digest } from '../server/app.js';
import { parseSchedule, publicEvent } from '../server/domain.js';

// Set TEST_DATABASE_URL to a dedicated MySQL database; this suite deletes its application tables.
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('Set TEST_DATABASE_URL to a dedicated MySQL database before running tests.');
const db: Database = createDatabase(databaseUrl);
let time = new Date('2026-12-20T21:59:00Z');
const app = createApp(db, { now: () => time, origin: 'http://localhost:5173', secure: false });
const post = (path: string) => request(app).post(path).set('Origin','http://localhost:5173');
const put = (path: string) => request(app).put(path).set('Origin','http://localhost:5173');
let cookie = '';
const payload = (more = {}) => ({ token: randomBytes(32).toString('hex'), choice: 'girl', anonymous: false, name: 'Ana Pérez', ...more });
before(async () => {
  for (const statement of (await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8')).split(';').map(value => value.trim()).filter(Boolean)) await db.query(statement);
  await db.query('DELETE FROM sessions'); await db.query('DELETE FROM admins');
  await db.query('INSERT INTO admins (username,password_hash) VALUES (?,?)', ['daniela', await hash('clave-local-de-prueba', 4)]);
  const res = await post('/api/admin/login').send({ username: 'daniela', password: 'clave-local-de-prueba' });
  assert.equal(res.status,200); cookie = res.headers['set-cookie'][0].split(';')[0];
  assert.match(res.headers['set-cookie'][0], /HttpOnly/); assert.match(res.headers['set-cookie'][0], /SameSite=Strict/);
});
beforeEach(async () => { time = new Date('2026-12-20T21:59:00Z'); await db.query('DELETE FROM votes'); await db.query('UPDATE event SET scheduled_at=?,result=NULL,published_at=NULL WHERE id=1', ['2026-12-20T22:00:00Z']); });
after(async () => { await db.end(); });

test('fecha argentina se convierte a UTC y los cuatro estados no filtran el resultado', () => {
  assert.equal(parseSchedule('2026-12-20T19:00'), '2026-12-20T22:00:00.000Z');
  assert.throws(() => parseSchedule('2026-02-30T19:00'));
  for (const scheduled_at of [null,'2026-12-20T22:00:00Z','2026-12-20T21:58:00Z']) {
    const event = publicEvent({ scheduled_at, result: 'girl', published_at: null }, { girl: 4, boy: 3 }, time);
    assert.equal('result' in event,false);
    assert.equal(event.state, scheduled_at === null ? 'unscheduled' : scheduled_at.endsWith('22:00:00Z') ? 'scheduled' : 'waiting');
  }
});
test('votos con nombre, alias y anónimos, con y sin comentario; nombres repetidos admitidos', async () => {
  for (const name of ['Ana Pérez', 'fedesan']) for (const anonymous of [true,false]) for (const comment of ['', '¡Ya te queremos!']) {
    assert.equal((await post('/api/votes').send(payload({ name, anonymous, comment }))).status,200);
  }
  const votes = (await db.query('SELECT * FROM votes')).rows;
  assert.equal(votes.length,8); assert.equal(votes.filter(v => v.name === null).length,4);
  assert.equal(votes.filter(v => v.name === 'fedesan').length,2);
  assert.equal(votes.filter(v => v.comment !== null).length,4);
  const state = await request(app).get('/api/state');
  assert.equal(state.body.total,8); assert.equal('votes' in state.body,false);
  assert.deepEqual(state.body.voteCounts, { girl: 8, boy: 0 });
});
test('reintentos y dobles clics guardan un voto; corrección y anonimato borran el nombre', async () => {
  const vote = payload({ comment: 'hola' });
  const responses = await Promise.all([post('/api/votes').send(vote),post('/api/votes').send(vote)]);
  assert.ok(responses.every(r => r.status === 200));
  assert.equal(Number((await db.query('SELECT count(*) AS total FROM votes')).rows[0].total),1);
  const firstUpdated = (await db.query('SELECT updated_at FROM votes')).rows[0].updated_at;
  time = new Date(time.getTime()+1000);
  assert.equal((await post('/api/votes').send(vote)).status,200);
  assert.equal(new Date((await db.query('SELECT updated_at FROM votes')).rows[0].updated_at).toISOString(),new Date(firstUpdated).toISOString());
  assert.equal((await post('/api/votes').send({ ...vote, choice: 'boy', anonymous: true })).status,200);
  const saved = await request(app).get('/api/vote').set('x-vote-token',vote.token);
  assert.deepEqual(saved.body.vote, { choice: 'boy', name: null, comment: 'hola', anonymous: true });
  assert.notEqual((await db.query('SELECT token_hash FROM votes')).rows[0].token_hash,vote.token);
  assert.equal((await request(app).get('/api/vote').set('x-vote-token',randomBytes(32).toString('hex'))).body.vote,null);
  const state = (await request(app).get('/api/state')).body;
  assert.equal(state.total,1);
  assert.deepEqual(state.voteCounts, { girl: 0, boy: 1 });
});
test('servidor valida elección, nombre, comentario, token y origen', async () => {
  for (const invalid of [{choice:''},{name:undefined},{name:''},{name:'   '},{name:'x'.repeat(101)},{comment:'x'.repeat(1001)},{token:'fake'}]) assert.equal((await post('/api/votes').send(payload(invalid))).status,400);
  assert.equal((await request(app).post('/api/votes').send(payload())).status,403);
});
test('sin fecha permite votar; al horario exacto rechaza votos y correcciones', async () => {
  await db.query('UPDATE event SET scheduled_at=NULL WHERE id=1');
  const vote = payload(); assert.equal((await post('/api/votes').send(vote)).status,200);
  await db.query('UPDATE event SET scheduled_at=? WHERE id=1',['2026-12-20T22:00:00Z']);
  time = new Date('2026-12-20T22:00:00Z');
  assert.equal((await post('/api/votes').send(vote)).status,409);
  assert.equal((await post('/api/votes').send(payload())).status,409);
});
test('panel y publicación requieren sesión y las condiciones se verifican en backend', async () => {
  assert.equal((await request(app).get('/api/admin')).status,401);
  assert.equal((await post('/api/admin/reveal').send({confirmedResult:'girl'})).status,401);
  assert.equal((await put('/api/admin/result').set('Cookie',cookie).send({result:'girl'})).status,200);
  assert.equal('result' in (await request(app).get('/api/state')).body,false);
  assert.equal((await post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'girl'})).status,409);
  time = new Date('2026-12-20T22:07:00Z');
  assert.equal((await request(app).get('/api/state')).body.state,'waiting');
  assert.equal((await put('/api/admin/schedule').set('Cookie',cookie).send({localDate:'2026-12-21T19:00'})).status,409);
  assert.equal((await post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'boy'})).status,409);
  assert.equal((await post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'girl'})).status,200);
  const revealed = (await request(app).get('/api/state')).body;
  assert.equal(revealed.result,'girl'); assert.equal(revealed.state,'revealed');
  assert.equal((await post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'girl'})).status,409);
  assert.equal((await put('/api/admin/result').set('Cookie',cookie).send({result:'boy'})).status,409);
});
test('se puede cambiar la fecha futura y corregir el resultado; no publicar sin fecha o resultado', async () => {
  assert.equal((await put('/api/admin/schedule').set('Cookie',cookie).send({localDate:'2026-12-21T19:00'})).status,200);
  assert.equal(new Date((await db.query('SELECT scheduled_at FROM event')).rows[0].scheduled_at).toISOString(),'2026-12-21T22:00:00.000Z');
  assert.equal((await put('/api/admin/result').set('Cookie',cookie).send({result:'girl'})).status,200);
  assert.equal((await put('/api/admin/result').set('Cookie',cookie).send({result:'boy'})).status,200);
  await db.query('UPDATE event SET scheduled_at=NULL WHERE id=1');
  assert.equal((await post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'boy'})).status,409);
  await db.query('UPDATE event SET scheduled_at=?,result=NULL WHERE id=1',['2026-12-20T21:58:00Z']);
  assert.equal((await post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'boy'})).status,409);
});
test('sesiones vencidas o revocadas no acceden', async () => {
  const t = randomBytes(32).toString('hex');
  const admin = (await db.query('SELECT id FROM admins WHERE username=?',['daniela'])).rows[0];
  await db.query('INSERT INTO sessions (token_hash,admin_id,expires_at) VALUES (?,?,?)',[digest(t),admin.id,new Date(time.getTime()-1)]);
  assert.equal((await request(app).get('/api/admin').set('Cookie',`baby_session=${t}`)).status,401);
});
test('PostgreSQL real: confirmaciones simultáneas producen una sola publicación', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  time = new Date('2026-12-20T22:07:00Z'); await db.query("UPDATE event SET result='girl' WHERE id=1");
  const responses = await Promise.all([1,2].map(() => post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'girl'})));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
});
test('dos conexiones SSE reciben la publicación; una nueva consulta obtiene el resultado', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const abort = new AbortController();
  const deadline = setTimeout(() => abort.abort(),5000);
  try {
    const streams = await Promise.all([1,2].map(() => fetch(`${base}/api/events`,{signal:abort.signal})));
    const readers = streams.map(s=>s.body!.getReader());
    for (const reader of readers) assert.match(new TextDecoder().decode((await reader.read()).value),/event: change/);
    await put('/api/admin/result').set('Cookie',cookie).send({result:'boy'});
    time = new Date('2026-12-20T22:07:00Z');
    for (let i=0;i<2;i++) {
      const state = await (await fetch(`${base}/api/state`)).json();
      assert.equal(state.state,'waiting'); assert.equal('result' in state,false);
    }
    assert.equal((await post('/api/admin/reveal').set('Cookie',cookie).send({confirmedResult:'boy'})).status,200);
    for (const reader of readers) {
      const text = new TextDecoder().decode((await reader.read()).value);
      assert.equal(text,'event: change\ndata: {}\n\n');
      const state = await (await fetch(`${base}/api/state`)).json();
      assert.equal(state.state,'revealed'); assert.equal(state.result,'boy');
    }
    assert.equal((await (await fetch(`${base}/api/state`)).json()).result,'boy');
  } finally { clearTimeout(deadline); abort.abort(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
