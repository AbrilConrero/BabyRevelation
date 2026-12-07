import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../server/app.js';
import type { Database } from '../server/db.js';

test('el estado público expone recuentos numéricos y oculta datos privados en todos los estados', async () => {
  const now = new Date('2026-12-20T22:00:00Z');
  const scheduledAt = '2026-12-20T21:00:00Z';
  const event = { id: 1, scheduled_at: scheduledAt as string | null, result: 'boy', published_at: null as string | null };
  let counts = { girl: '0', boy: '0' };
  // Isolate the public API contract without connecting to the event's database.
  const db: Database = {
    async query<T>(sql: string) {
      let rows: unknown[];
      if (sql === 'SELECT * FROM event WHERE id=1') rows = [event];
      else if (/COUNT\(CASE WHEN choice='girl'/.test(sql) && /COUNT\(CASE WHEN choice='boy'/.test(sql)) rows = [counts];
      else throw new Error(`Unexpected query: ${sql}`);
      return { rows: rows as T[], rowCount: rows.length };
    },
    async connect() { throw new Error('Read-only endpoint'); },
    async end() {},
    release() {},
  };
  const app = createApp(db, { now: () => now });

  for (const state of ['unscheduled', 'scheduled', 'waiting', 'revealed']) {
    event.scheduled_at = state === 'unscheduled' ? null : state === 'scheduled' ? '2026-12-21T22:00:00Z' : scheduledAt;
    event.published_at = state === 'revealed' ? now.toISOString() : null;
    for (const [girl, boy] of [[0, 0], [3, 2], [0, 7]]) {
      counts = { girl: String(girl), boy: String(boy) };
      const response = await request(app).get('/api/state');
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, {
        state,
        scheduledAt: event.scheduled_at,
        publishedAt: event.published_at,
        total: girl + boy,
        voteCounts: { girl, boy },
        serverNow: now.toISOString(),
        ...(state === 'revealed' ? { result: 'boy' } : {}),
      });
    }
  }
});
