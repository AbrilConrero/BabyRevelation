import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { compare } from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import type { Database, DbClient } from './db.js';
import { z, ZodError } from 'zod';
import { choiceSchema, parseSchedule, publicEvent, voteSchema } from './domain.js';

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
const wrap = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

export function createApp(db: Database, options: { now?: () => Date; origin?: string; secure?: boolean } = {}) {
  const app = express();
  const now = options.now ?? (() => new Date());
  const secure = options.secure ?? process.env.NODE_ENV === 'production';
  const clients = new Set<Response>();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    if (origin) {
      res.vary('Origin');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Vote-Token');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  const getPublic = async () => {
    const event = (await db.query('SELECT * FROM event WHERE id=1')).rows[0];
    const counts = (await db.query(`SELECT
      COUNT(CASE WHEN choice='girl' THEN 1 END) AS girl,
      COUNT(CASE WHEN choice='boy' THEN 1 END) AS boy
      FROM votes`)).rows[0];
    return publicEvent(event, { girl: Number(counts.girl), boy: Number(counts.boy) }, now());
  };
  // Send only a signal. Each tab fetches a fresh, sanitized snapshot on every signal/reconnection.
  const broadcast = () => { for (const client of clients) client.write('event: change\ndata: {}\n\n'); };
  async function transaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
    const client = await db.connect();
    try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  const auth = wrap(async (req, _res, next) => {
    const token = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('baby_session='))?.slice(13);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new HttpError(401, 'Iniciá sesión para continuar.');
    const result = await db.query('SELECT admin_id FROM sessions WHERE token_hash=? AND expires_at>?', [digest(token), now()]);
    if (!result.rowCount) throw new HttpError(401, 'La sesión venció. Volvé a ingresar.');
    next();
  });
  app.get('/api/state', wrap(async (_req, res) => res.json(await getPublic())));
  app.get('/api/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders(); clients.add(res); res.write('retry: 3000\nevent: change\ndata: {}\n\n');
    const timer = setInterval(() => res.write(': heartbeat\n\n'), 15000);
    req.on('close', () => { clearInterval(timer); clients.delete(res); });
  });
  app.post('/api/votes', rateLimit({ windowMs: 60000, limit: 40 }), wrap(async (req, res) => {
    const input = voteSchema.parse(req.body);
    await transaction(async client => {
      // Shared event lock serializes closing/publication with every write, including corrections.
      const event = (await client.query('SELECT * FROM event WHERE id=1 FOR UPDATE')).rows[0];
      const time = now();
      if (event.published_at || (event.scheduled_at && new Date(event.scheduled_at) <= time)) throw new HttpError(409, 'La votación ya cerró. ¡A esperar la sorpresa!');
      const name = input.anonymous ? null : input.name;
      const comment = input.comment || null;
      const previous = (await client.query('SELECT choice,name,comment FROM votes WHERE token_hash=?', [digest(input.token)])).rows[0];
      if (previous && previous.choice === input.choice && previous.name === name && previous.comment === comment) return;
      await client.query(`INSERT INTO votes (token_hash,choice,name,comment,created_at,updated_at) VALUES (?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE choice=VALUES(choice),name=VALUES(name),comment=VALUES(comment),updated_at=VALUES(updated_at)`,
        [digest(input.token), input.choice, name, comment, time, time]);
    });
    broadcast(); res.json({ ok: true });
  }));
  app.get('/api/vote', wrap(async (req, res) => {
    const token = z.string().regex(/^[a-f0-9]{64}$/).parse(req.get('x-vote-token'));
    const vote = (await db.query('SELECT choice,name,comment FROM votes WHERE token_hash=?', [digest(token)])).rows[0];
    res.json({ vote: vote ? { ...vote, anonymous: vote.name === null } : null });
  }));
  const loginLimit = rateLimit({ windowMs: 15 * 60000, limit: 10, message: { error: 'Demasiados intentos. Probá en 15 minutos.' } });
  app.post('/api/admin/login', loginLimit, wrap(async (req, res) => {
    const input = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(72) }).parse(req.body);
    if (Buffer.byteLength(input.password, 'utf8') > 72) throw new HttpError(400, 'La contraseña supera el máximo de 72 bytes.');
    const user = (await db.query('SELECT * FROM admins WHERE username=?', [input.username])).rows[0];
    // Always compare, including unknown users, to reduce username enumeration.
    const fallbackHash = '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
    const valid = await compare(input.password, user?.password_hash ?? fallbackHash);
    if (!user || !valid) throw new HttpError(401, 'Usuario o contraseña incorrectos.');
    const token = randomBytes(32).toString('hex');
    await db.query('DELETE FROM sessions WHERE expires_at<=?', [now()]);
    await db.query('INSERT INTO sessions (token_hash,admin_id,expires_at) VALUES (?,?,?)', [digest(token), user.id, new Date(now().getTime() + 12*3600000)]);
    res.cookie('baby_session', token, { httpOnly: true, secure, sameSite: 'strict', maxAge: 12*3600000, path: '/api/admin' });
    res.json({ ok: true });
  }));
  app.use('/api/admin', auth);
  app.post('/api/admin/logout', wrap(async (req, res) => {
    const token = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('baby_session='))?.slice(13);
    if (token) await db.query('DELETE FROM sessions WHERE token_hash=?', [digest(token)]);
    res.clearCookie('baby_session', { path: '/api/admin', httpOnly: true, secure, sameSite: 'strict' }); res.json({ ok: true });
  }));
  app.get('/api/admin', wrap(async (_req, res) => {
    const event = (await db.query('SELECT * FROM event WHERE id=1')).rows[0];
    const votes = (await db.query('SELECT choice,name,comment,created_at,updated_at FROM votes ORDER BY created_at DESC')).rows;
    res.json({ event, votes, serverNow: now().toISOString() });
  }));
  app.put('/api/admin/schedule', wrap(async (req, res) => {
    const { localDate } = z.object({ localDate: z.string().nullable() }).parse(req.body);
    let schedule: string | null = null;
    if (localDate !== null) {
      try { schedule = parseSchedule(localDate); } catch { throw new HttpError(400, 'Ingresá una fecha y hora válidas.'); }
    }
    await transaction(async client => {
      const event = (await client.query('SELECT * FROM event WHERE id=1 FOR UPDATE')).rows[0];
      const time = now();
      if (event.published_at || (event.scheduled_at && new Date(event.scheduled_at) <= time)) throw new HttpError(409, 'La fecha vigente ya llegó y no puede modificarse.');
      if (schedule && new Date(schedule) <= time) throw new HttpError(400, 'Elegí una fecha futura.');
      await client.query('UPDATE event SET scheduled_at=? WHERE id=1', [schedule ? new Date(schedule) : null]);
    }); broadcast(); res.json({ ok: true });
  }));
  app.put('/api/admin/result', wrap(async (req, res) => {
    const { result } = z.object({ result: choiceSchema }).parse(req.body);
    await transaction(async client => {
      const event = (await client.query('SELECT * FROM event WHERE id=1 FOR UPDATE')).rows[0];
      if (event.published_at) throw new HttpError(409, 'La revelación ya fue publicada.');
      await client.query('UPDATE event SET result=? WHERE id=1', [result]);
    }); res.json({ ok: true });
  }));
  app.post('/api/admin/reveal', wrap(async (req, res) => {
    const { confirmedResult } = z.object({ confirmedResult: choiceSchema }).parse(req.body);
    await transaction(async client => {
      const event = (await client.query('SELECT * FROM event WHERE id=1 FOR UPDATE')).rows[0];
      if (event.published_at) throw new HttpError(409, 'La revelación ya fue publicada.');
      if (!event.scheduled_at || new Date(event.scheduled_at) > now()) throw new HttpError(409, 'Todavía no llegó la fecha de la revelación.');
      if (!event.result) throw new HttpError(409, 'Guardá el resultado primero.');
      if (event.result !== confirmedResult) throw new HttpError(409, 'El resultado cambió. Revisalo antes de confirmar.');
      await client.query('UPDATE event SET published_at=? WHERE id=1', [now()]);
    }); broadcast(); res.json({ ok: true });
  }));
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof ZodError || err.type === 'entity.parse.failed' ? 400 : err instanceof HttpError ? err.status : 500;
    console.error('[API error]', {
      time: new Date().toISOString(), method: req.method, path: req.path, status,
      ...(err instanceof ZodError ? { validation: err.issues.map(issue => ({ path: issue.path, code: issue.code })) } : {}),
      ...(err instanceof HttpError ? { reason: err.message } : {}),
      ...(status === 500 ? { name: err?.name, code: err?.code, errno: err?.errno, sqlState: err?.sqlState } : {})
    });
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Datos inválidos.' });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Solicitud inválida.' });
    res.status(500).json({ error: 'No pudimos completar la operación. Volvé a intentar.' });
  });
  return app;
}
