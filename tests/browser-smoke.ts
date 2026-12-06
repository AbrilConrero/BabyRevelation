// Uses an installed Chrome and a disposable SQL emulator; never connects to production.
import { spawn } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import express from 'express';
import { createDatabase } from '../server/db.js';
import { hash } from 'bcryptjs';
import { createApp } from '../server/app.js';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('Set TEST_DATABASE_URL to a dedicated MySQL database before running browser tests.');
const db = createDatabase(databaseUrl);
for (const statement of (await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8')).split(';').map(value => value.trim()).filter(Boolean)) await db.query(statement);
await db.query('DELETE FROM sessions'); await db.query('DELETE FROM admins'); await db.query('DELETE FROM votes');
await db.query('INSERT INTO admins (username,password_hash) VALUES (?,?)', ['qa',await hash('solo-para-pruebas',4)]);
await db.query('UPDATE event SET scheduled_at=? WHERE id=1',[new Date(Date.now()+25000)]);
const origin = 'http://127.0.0.1:4179';
const app = createApp(db, { origin, secure:false });
app.use(express.static(resolve('dist')));
app.get('*', (_req,res) => res.sendFile(resolve('dist/index.html')));
const server = app.listen(4179,'127.0.0.1');
await new Promise<void>(r => server.once('listening',r));
assert.equal((await fetch(origin)).status,200);
await mkdir('.qa',{recursive:true});
const chrome = spawn(process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9224', `--user-data-dir=${resolve('.qa/chrome-profile')}`,
  '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank'
], { windowsHide:true, stdio:'ignore' });
let spawnError: Error | null = null;
chrome.on('error', error => { spawnError = error; });
class Tab {
  socket: WebSocket;
  serial = 0;
  pending = new Map<number,{resolve:(v:any)=>void;reject:(e:any)=>void}>();
  constructor(url:string) {
    this.socket = new WebSocket(url);
    this.socket.onmessage = e => {
      const data = JSON.parse(String(e.data));
      if(data.method==='Runtime.exceptionThrown') console.error('Browser exception:',JSON.stringify(data.params));
      if(data.method==='Log.entryAdded' && data.params.entry.level==='error') console.error('Browser log:',JSON.stringify(data.params.entry));
      const call = this.pending.get(data.id);
      if (call) { this.pending.delete(data.id); data.error ? call.reject(data.error) : call.resolve(data.result); }
    };
  }
  async ready() { await new Promise<void>((r,j)=>{this.socket.onopen=()=>r();this.socket.onerror=j;}); }
  call(method:string,params:Record<string,unknown>={}) {
    return new Promise<any>((resolve,reject)=>{
      const id=++this.serial;
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(`CDP timeout: ${method}`));},10000);
      this.pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
      this.socket.send(JSON.stringify({id,method,params}));
    });
  }
  async eval(expression:string) {
    const data = await this.call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(data.exceptionDetails) throw new Error(JSON.stringify(data.exceptionDetails));
    return data.result.value;
  }
  async until(expression:string,timeout=8000) {
    const end=Date.now()+timeout;
    while(Date.now()<end) { if(await this.eval(expression)) return; await wait(100); }
    const page = await this.eval('JSON.stringify({url:location.href,text:document.body.innerText,html:document.documentElement.outerHTML.slice(0,2000),width:innerWidth,height:innerHeight})');
    try { await this.screenshot('failure'); } catch {}
    throw new Error(`Browser condition failed: ${expression}; page: ${page}`);
  }
  async screenshot(name:string) { await this.call('Page.bringToFront'); const {data}=await this.call('Page.captureScreenshot',{captureBeyondViewport:true});await writeFile(resolve(`.qa/${name}.png`),Buffer.from(data,'base64')); }
}
const tabs: Tab[] = [];
async function tab(path='/',mobile=false) {
  const target=await (await fetch(`http://127.0.0.1:9224/json/new?about:blank`,{method:'PUT'})).json();
  const t=new Tab(target.webSocketDebuggerUrl);await t.ready();tabs.push(t);
  await t.call('Runtime.enable');await t.call('Log.enable');
  await t.call('Emulation.setDeviceMetricsOverride',{width:mobile?390:1440,height:mobile?844:1000,deviceScaleFactor:1,mobile});
  await t.call('Page.enable');
  const navigation = await t.call('Page.navigate',{url:origin+path});
  if(navigation.errorText) throw new Error(`Navigation error: ${navigation.errorText}`);
  await t.until('!!document.querySelector("h1")');return t;
}
const setInput = (selector:string,value:string) => `(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`;
try {
  let connected=false;
  for(let i=0;i<30;i++){if(spawnError)throw spawnError;if(chrome.exitCode!==null)throw new Error(`Chrome exited with code ${chrome.exitCode}`);try{await fetch('http://127.0.0.1:9224/json/version',{signal:AbortSignal.timeout(500)});connected=true;break;}catch{await wait(100);}}
  assert.ok(connected,'Chrome debugging did not start. Set CHROME_PATH to an installed Chrome executable.');
  const first=await tab('/',true);const second=await tab();
  await first.until('!!document.querySelector(".countdown") && !document.querySelector("fieldset").disabled');
  assert.equal(await first.eval('document.documentElement.scrollWidth > innerWidth'),false);
  await second.screenshot('desktop');
  await first.eval('document.querySelector("#prediccion").scrollIntoView()');
  await first.screenshot('mobile-form');
  await first.eval('document.querySelector("input[value=girl]").click()');
  await first.eval(setInput('input[autocomplete=name]','Ana Pérez'));
  await first.eval(setInput('textarea','¡Te esperamos con amor!'));
  await first.eval('document.querySelector("input[type=checkbox]").click()');
  await first.until('!document.querySelector("input[autocomplete=name]")');
  await first.eval('document.querySelector(".submit").click()');
  await first.until('document.body.innerText.includes("¡Tu predicción quedó guardada!")');
  assert.equal((await db.query('SELECT name FROM votes')).rows[0].name,null);
  await first.eval('document.querySelector(".saved button").click()');
  await first.eval('document.querySelector("input[value=boy]").click()');
  await first.eval('document.querySelector(".submit").click()');
  await first.until('!!document.querySelector(".saved")');
  assert.equal((await db.query('SELECT choice FROM votes')).rows[0].choice,'boy');
  const admin=await tab('/admin/login',true);
  await admin.until('!!document.querySelector("input[autocomplete=username]")');
  await admin.eval(setInput('input[autocomplete=username]','qa'));
  await admin.eval(setInput('input[type=password]','solo-para-pruebas'));
  await admin.eval('document.querySelector("form button").click()');
  await admin.until('!!document.querySelector(".admin-grid")');
  await admin.eval('document.querySelector("input[name=result]").click()');
  await admin.eval('document.querySelectorAll("form")[1].querySelector("button").click()');
  await admin.until('document.body.innerText.includes("Resultado guardado en privado")');
  assert.equal('result' in await (await fetch(origin+'/api/state')).json(),false);
  await first.until('document.body.innerText.includes("¡Ya es la hora!")',35000);
  await second.until('document.body.innerText.includes("¡Ya es la hora!")',35000);
  await wait(1500);
  assert.equal((await (await fetch(origin+'/api/state')).json()).state,'waiting');
  await first.screenshot('mobile-waiting');
  await admin.until('!document.querySelector(".publish button").disabled');
  await admin.eval('document.querySelector(".publish button").click()');
  await admin.until('document.querySelector("dialog").open');
  assert.ok(await admin.eval('document.querySelector("dialog").innerText.includes("¡Es una niña!")'));
  await admin.eval('document.querySelector("dialog .secondary").click()');
  assert.equal((await (await fetch(origin+'/api/state')).json()).state,'waiting');
  await admin.eval('document.querySelector(".publish button").click()');
  await admin.eval('document.querySelector("dialog .primary").click()');
  for(const t of [first,second]) await t.until('document.body.innerText.includes("¡Es una nena!")');
  const third=await tab('/',true);await third.until('document.body.innerText.includes("¡Es una nena!")');
  await third.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await third.until('document.querySelector(".reveal-experience")?.dataset.phase === "completed"');
  assert.equal(await third.eval('!!document.querySelector(".celebration-confetti")'),false);
  assert.equal(await third.eval('document.documentElement.scrollWidth > innerWidth'),false);
  await third.screenshot('mobile-revealed');
  console.log('Browser OK: mobile form, anonymous vote, correction, admin login/save/dialog, two waiting tabs, live reveal, late arrival, reduced motion, no horizontal overflow. Screenshots: .qa/');
} finally {
  for(const t of tabs)t.socket.close();
  chrome.kill();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));await db.end();
}
