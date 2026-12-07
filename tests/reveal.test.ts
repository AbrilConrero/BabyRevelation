import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sequenceFrame, REVEAL_TIMINGS } from '../src/reveal/sequence';
import { publicEvent } from '../server/domain';

const publishedAt = '2026-12-20T22:00:00.000Z';
const start = Date.parse(publishedAt);

test('la secuencia dura 11,5 segundos y respeta los límites de cada etapa', () => {
  for (const [elapsed, phase] of [[0,'countdown'],[2999,'countdown'],[3000,'burst'],[3999,'burst'],[4000,'revealing'],[5999,'revealing'],[6000,'celebrating'],[11499,'celebrating'],[11500,'completed']] as const) {
    assert.equal(sequenceFrame(publishedAt, start + elapsed).phase, phase);
  }
  assert.equal(REVEAL_TIMINGS.completed, 11500);
  assert.deepEqual([0,1000,2000].map(ms => sequenceFrame(publishedAt, start + ms).countdown), [3,2,1]);
});

test('eventos duplicados y reconexiones derivan la etapa de publishedAt', () => {
  const snapshot = sequenceFrame(publishedAt, start + 7800);
  assert.equal(snapshot.phase, 'celebrating');
  assert.deepEqual(sequenceFrame(publishedAt, start + 7800), snapshot);
  assert.equal(sequenceFrame(publishedAt, start + 16000).phase, 'completed');
  assert.equal(sequenceFrame(publishedAt, start + 86400000).phase, 'completed');
});

test('sin publicación se espera; un reloj adelantado no genera números mayores a tres', () => {
  assert.equal(sequenceFrame(null, start).phase, 'waiting');
  assert.equal(sequenceFrame('invalid', start).phase, 'waiting');
  assert.equal(sequenceFrame(publishedAt, start - 2000).countdown, 3);
});

test('movimiento reducido presenta inmediatamente el resultado autorizado', () => {
  assert.equal(sequenceFrame(publishedAt, start, true).phase, 'completed');
  assert.equal(sequenceFrame(null, start, true).phase, 'waiting');
});

test('la API pública no anticipa el sexo ni al llegar la hora programada', () => {
  for (const result of ['girl','boy']) {
    const event = {result, scheduled_at:publishedAt, published_at:null};
    for (const time of [start - 1000, start, start + 1000]) {
      const response = publicEvent(event, { girl: 3, boy: 2 }, new Date(time));
      assert.equal('result' in response, false);
      assert.equal(response.publishedAt, null);
    }
    const published = publicEvent({...event, published_at:publishedAt}, { girl: 3, boy: 2 }, new Date(start));
    assert.equal(published.result, result);
    assert.equal(published.publishedAt, publishedAt);
  }
});
