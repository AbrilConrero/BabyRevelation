// Tests the real built UI against a simulated public API. No MySQL connection or real event writes.
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer as createPortReservation } from 'node:net';
import assert from 'node:assert/strict';
import express from 'express';
import type { Response } from 'express';
import { createServer as createViteServer } from 'vite';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
let state = 'scheduled';
let result = 'girl';
let publishedAt: string | null = null;
const serverOffset = 45000;
let scheduledAt = new Date(Date.now() + serverOffset + 600000).toISOString();
let voteCounts = { girl: 0, boy: 0 };
let eventsAvailable = true;
const streams = new Set<Response>();
const app = express();
app.get('/api/state', (_req, res) => res.json({ state, ...(state === 'revealed' ? { result } : {}), publishedAt, scheduledAt, serverNow: new Date(Date.now() + serverOffset).toISOString(), total: voteCounts.girl + voteCounts.boy, voteCounts }));
app.get('/api/admin', (_req, res) => res.json({
  event: { scheduled_at: scheduledAt, result, published_at: publishedAt },
  serverNow: new Date(Date.now() + serverOffset).toISOString(),
  votes: (['girl', 'boy'] as const).flatMap(choice => Array.from({ length: voteCounts[choice] }, () => ({
    choice, name: 'Nombre privado', comment: 'Mensaje privado', created_at: scheduledAt, updated_at: scheduledAt,
  }))),
}));
app.get('/api/vote', (req, res) => {
  const vote = new URL(req.get('referer') ?? 'http://localhost').searchParams.get('vote');
  res.json({ vote: vote ? { choice: vote, name: 'Invitado de prueba', anonymous: false, comment: '' } : null });
});
app.get('/api/events', (_req, res) => {
  if (!eventsAvailable) { res.sendStatus(503); return; }
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  res.flushHeaders(); res.write('retry: 200\nevent: change\ndata: {}\n\n');
  streams.add(res); res.on('close', () => streams.delete(res));
});
app.use(express.static(resolve('dist')));
app.get('*', (_req, res) => res.sendFile(resolve('dist/index.html')));
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(r => server.once('listening', r));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const origin = `http://127.0.0.1:${address.port}`;
const broadcast = () => { for (const stream of streams) stream.write('event: change\ndata: {}\n\n'); };
const tabs: Tab[] = [];
await mkdir('.qa', { recursive: true });
const profile = await mkdtemp(resolve('.qa/reveal-chrome-'));
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
let spawnError: Error | undefined;
chrome.on('error', error => { spawnError = error; });
let debugOrigin = '';
let dev: Awaited<ReturnType<typeof createViteServer>> | undefined;

class Tab {
  private serial = 0;
  private pending = new Map<number, { resolve: (value: any) => void; reject: (error: any) => void }>();
  readonly errors: string[] = [];
  readonly requests: string[] = [];
  constructor(readonly socket: WebSocket) {
    socket.onmessage = e => {
      const data = JSON.parse(String(e.data));
      if (data.method === 'Runtime.exceptionThrown') this.errors.push(JSON.stringify(data.params));
      if (data.method === 'Network.requestWillBeSent') this.requests.push(data.params.request.url);
      const pending = this.pending.get(data.id);
      if (pending) { this.pending.delete(data.id); data.error ? pending.reject(data.error) : pending.resolve(data.result); }
    };
  }
  call(method: string, params: Record<string, unknown> = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = ++this.serial;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 10000);
      this.pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression: string) {
    const data = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (data.exceptionDetails) throw new Error(JSON.stringify(data.exceptionDetails));
    return data.result.value;
  }
  async until(expression: string, timeout = 15000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) { if (await this.eval(expression)) return; await wait(80); }
    throw new Error(`Condition failed: ${expression}; ${await this.eval('document.body.innerText')}`);
  }
  async screenshot(name: string) {
    const { data } = await this.call('Page.captureScreenshot');
    await writeFile(`.qa/${name}.png`, Buffer.from(data, 'base64'));
  }
}

async function tab(width: number, height: number, path = '/', reduced = false, base = origin) {
  const target = await (await fetch(`${debugOrigin}/json/new?about:blank`, { method: 'PUT' })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => { socket.onopen = () => resolve(); socket.onerror = reject; });
  const t = new Tab(socket); tabs.push(t);
  await t.call('Runtime.enable'); await t.call('Page.enable'); await t.call('Network.enable');
  await t.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  if (reduced) await t.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await t.call('Page.navigate', { url: base + path });
  return t;
}

const phase = (name: string) => `document.querySelector('.reveal-experience')?.dataset.phase === '${name}'`;
const visibleAnswer = `(()=>{const r=document.querySelector('.reveal-answer')?.getBoundingClientRect();return !!r && r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth})()`;
try {
  for (let i = 0; i < 60; i++) {
    if (spawnError) throw spawnError;
    try { const port = (await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; debugOrigin = `http://127.0.0.1:${port}`; await fetch(`${debugOrigin}/json/version`); break; }
    catch { await wait(100); }
  }
  assert.ok(debugOrigin, 'Chrome did not start; configure CHROME_PATH.');
  const mobile = await tab(390, 844, '/?vote=girl');
  const desktop = await tab(1440, 900, '/?vote=boy');
  const admin = await tab(390, 844, '/admin');
  const charts = [mobile, desktop, admin];
  const chartCount = (choice: string) => `document.querySelector('.vote-results-option.${choice} .vote-results-count')?.textContent`;
  const chartPercent = (choice: string) => `document.querySelector('.vote-results-option.${choice} .vote-results-percent')?.textContent`;
  for (const t of charts) {
    await t.until('!!document.querySelector(".vote-results")');
    assert.equal(await t.eval(chartCount('girl')), '0 votos');
    assert.equal(await t.eval(chartPercent('boy')), '0 %');
    assert.ok(await t.eval('document.querySelector(".vote-results-note").textContent.includes("Todavía no hay votos")'));
    assert.equal(await t.eval('document.querySelector(".vote-results-segment.girl").style.width'), '0%');
  }
  voteCounts = { girl: 2, boy: 1 }; broadcast();
  for (const t of charts) {
    await t.until(`${chartCount('girl')} === '2 votos'`);
    assert.equal(await t.eval(chartPercent('girl')), '67 %');
    assert.equal(await t.eval(chartPercent('boy')), '33 %');
    assert.equal(await t.eval('document.querySelector(".vote-results-total strong").textContent'), '3');
    assert.equal(await t.eval('document.documentElement.scrollWidth<=innerWidth'), true);
    await t.eval('document.querySelector(".vote-results").scrollIntoView({behavior:"instant",block:"center"})');
  }
  for (const t of [mobile, desktop]) assert.equal(await t.eval('document.body.innerText.includes("Nombre privado") || document.body.innerText.includes("Mensaje privado")'), false);
  await mobile.screenshot('votes-mobile'); await desktop.screenshot('votes-desktop'); await admin.screenshot('votes-admin-mobile');
  await admin.eval(`(()=>{const el=document.querySelector('input[type="datetime-local"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'2027-01-02T19:00');el.dispatchEvent(new Event('input',{bubbles:true}));document.querySelectorAll('input[name=result]')[1].click();})()`);
  // A correction changes the distribution while the total remains the same.
  voteCounts = { girl: 1, boy: 2 }; broadcast();
  for (const t of charts) {
    await t.until(`${chartCount('boy')} === '2 votos'`);
    assert.equal(await t.eval(chartPercent('girl')), '33 %');
    assert.equal(await t.eval('document.querySelector(".vote-results-total strong").textContent'), '3');
  }
  assert.equal(await admin.eval('document.querySelector("input[type=datetime-local]").value'), '2027-01-02T19:00');
  assert.equal(await admin.eval('document.querySelectorAll("input[name=result]")[1].checked'), true);
  voteCounts = { girl: 1, boy: 1 }; broadcast();
  for (const t of charts) await t.until(`${chartPercent('girl')} === '50 %' && ${chartPercent('boy')} === '50 %'`);
  voteCounts = { girl: 0, boy: 1 }; broadcast();
  for (const t of charts) {
    await t.until(`${chartPercent('boy')} === '100 %'`);
    assert.equal(await t.eval(chartCount('boy')), '1 voto');
    assert.equal(await t.eval('document.querySelector(".vote-results-total span").textContent'), 'voto en total');
  }
  // A dropped SSE connection must still update through the 10-second polling fallback.
  eventsAvailable = false;
  for (const stream of streams) stream.end();
  voteCounts = { girl: 2, boy: 1 };
  for (const t of charts) await t.until(`${chartCount('girl')} === '2 votos'`, 15000);
  eventsAvailable = true;
  state = 'waiting'; scheduledAt = new Date(Date.now() - 60000).toISOString(); broadcast();
  for (const t of [mobile, desktop]) {
    await t.until('!!document.querySelector(".reveal-waiting")');
    assert.equal(await t.eval('document.querySelector(".vote-results h2").textContent'), 'Así quedaron las predicciones');
    await t.eval('document.querySelector("#momento").scrollIntoView({behavior:"instant"})');
    assert.equal(await t.eval('!!document.querySelector(".reveal-answer")'), false);
  }
  await admin.call('Page.navigate', { url: 'about:blank' });
  state = 'revealed'; publishedAt = new Date(Date.now() + serverOffset).toISOString(); broadcast();
  for (const t of [mobile, desktop]) {
    await t.until(phase('countdown'));
    assert.equal(await t.eval('document.querySelector(".reveal-experience").classList.contains("theme-neutral")'), true);
    assert.equal(await t.eval('!!document.querySelector(".reveal-answer") || !!document.querySelector("canvas")'), false);
  }
  await mobile.screenshot('sequence-countdown');
  await mobile.until('document.querySelector(".reveal-countdown")?.textContent === "2"');
  broadcast(); broadcast();
  await mobile.until(phase('burst'));
  assert.equal(await mobile.eval('!!document.querySelector(".reveal-answer")'), false);
  await mobile.until(phase('revealing'));
  for (const t of [mobile, desktop]) {
    assert.equal(await t.eval(visibleAnswer), true, 'El resultado se ve sin scroll manual');
    assert.equal(await t.eval('document.querySelector(".reveal-answer").textContent'), '¡Es una nena!');
    assert.equal(await t.eval('document.activeElement.className'), 'reveal-answer');
    assert.equal(await t.eval('document.documentElement.scrollWidth<=innerWidth'), true);
  }
  const late = await tab(390, 640);
  await late.until('!!document.querySelector(".reveal-answer")');
  assert.equal(await late.eval('!!document.querySelector(".reveal-countdown")'), false, 'Ingreso tardío no reinicia');
  await mobile.until(phase('celebrating'));
  await mobile.call('Page.bringToFront');
  assert.equal(await mobile.eval('document.querySelectorAll(".reveal-balloon-track").length'), 8);
  await mobile.until('(()=>{const c=document.querySelector("canvas");return !!c && c.getContext("2d").getImageData(0,0,c.width,c.height).data.some(v=>v!==0)})()', 3000);
  await mobile.screenshot('sequence-celebrating-mobile'); await desktop.screenshot('sequence-celebrating-desktop');
  for (const stream of streams) stream.end();
  await late.call('Page.reload'); await late.until('!!document.querySelector(".reveal-answer")');
  assert.equal(await late.eval('!!document.querySelector(".reveal-countdown")'), false, 'Recargar conserva la etapa');
  await mobile.until(phase('completed'));
  await desktop.until('!!document.querySelector(".reveal-prediction")');
  assert.equal(await mobile.eval('document.querySelector(".reveal-prediction").textContent'), '¡Acertaste! Tu intuición no falló.');
  assert.equal(await desktop.eval('document.querySelector(".reveal-prediction").textContent'), '¡Qué hermosa sorpresa!');
  await late.until(phase('completed'));
  assert.equal(await late.eval('!!document.querySelector(".reveal-prediction")'), false);
  assert.equal(await mobile.eval('!!document.querySelector("canvas") || !!document.querySelector(".reveal-balloon-track")'), false);
  await mobile.eval('window.scrollTo({top:document.body.scrollHeight,behavior:"instant"})');
  const scroll = await mobile.eval('scrollY'); broadcast(); await wait(200);
  assert.equal(await mobile.eval('scrollY'), scroll, 'Duplicados no desplazan ni reinician');
  for (const t of [mobile, desktop, late]) await t.call('Page.navigate', { url: 'about:blank' });
  result = 'boy'; publishedAt = new Date(Date.now() + serverOffset - 20000).toISOString();
  const landscape = await tab(844, 390);
  await landscape.until(phase('completed'));
  assert.equal(await landscape.eval('document.querySelector(".reveal-answer").textContent'), '¡Es un nene!');
  assert.equal(await landscape.eval(visibleAnswer), true);
  assert.equal(await landscape.eval('document.documentElement.scrollWidth<=innerWidth'), true);
  await landscape.screenshot('sequence-final-landscape');
  publishedAt = new Date(Date.now() + serverOffset).toISOString();
  const reduced = await tab(390, 640, '/', true);
  await reduced.until(phase('completed'));
  assert.equal(await reduced.eval(visibleAnswer), true);
  assert.equal(await reduced.eval('!!document.querySelector("canvas") || !!document.querySelector(".reveal-countdown")'), false);
  await reduced.screenshot('sequence-reduced-motion');

  const reservation = createPortReservation();
  reservation.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => reservation.once('listening', resolve));
  const reserved = reservation.address(); assert.ok(reserved && typeof reserved !== 'string');
  const devPort = reserved.port;
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  dev = await createViteServer({ server: { host: '127.0.0.1', port: devPort, strictPort: true }, logLevel: 'error' });
  await dev.listen();
  const devAddress = dev.httpServer!.address(); assert.ok(devAddress && typeof devAddress !== 'string');
  const demo = await tab(390, 844, '/demo/revelacion', false, `http://127.0.0.1:${devAddress.port}`);
  await demo.until('!!document.querySelector(".reveal-demo-controls")');
  await demo.eval('(()=>{const selects=document.querySelectorAll("select");selects[0].value="boy";selects[0].dispatchEvent(new Event("change",{bubbles:true}));})()');
  await demo.eval('(()=>{const s=document.querySelectorAll("select")[1];s.value="correct";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await demo.eval('Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Final").click()');
  await demo.until(phase('completed'));
  assert.equal(await demo.eval('document.querySelector(".reveal-answer").textContent'), '¡Es un nene!');
  assert.equal(await demo.eval('document.querySelector(".reveal-prediction").textContent'), '¡Acertaste! Tu intuición no falló.');
  await demo.eval('document.querySelector("input[type=checkbox]").click()');
  await demo.eval('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.startsWith("Reiniciar")).click()');
  await demo.until(phase('completed'));
  assert.equal(demo.requests.some(url => new URL(url).pathname.startsWith('/api/')), false, 'La demo no consulta el evento real');
  for (const asset of await readdir('dist/assets')) if (asset.endsWith('.js')) assert.doesNotMatch(await readFile(resolve('dist/assets', asset), 'utf8'), /Demo de la revelación/, 'Demo excluida de producción');
  for (const t of tabs) assert.deepEqual(t.errors, [], 'Sin errores de React o JavaScript');
  console.log('OK: gráficos públicos/admin, votos/porcentajes, cero/empate/unanimidad, correcciones, SSE/polling, privacidad, formularios sin guardar, secuencia de revelación, móvil/escritorio/horizontal, movimiento reducido y demo aislada.');
} catch (error) {
  for (let i = 0; i < tabs.length; i++) { try { await tabs[i].screenshot(`sequence-failure-${i}`); } catch {} }
  throw error;
} finally {
  for (const t of tabs) t.socket.close();
  chrome.kill();
  for (const stream of streams) stream.end();
  server.closeAllConnections(); server.close();
  await dev?.close();
}
