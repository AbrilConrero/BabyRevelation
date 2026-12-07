import { useEffect, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { api } from './api';
import { VoteResults } from './VoteResults';
type Choice = 'girl' | 'boy';
type Vote = { choice: Choice; name: string | null; comment: string | null; created_at: string; updated_at: string };
type Data = { event: { scheduled_at: string | null; result: Choice | null; published_at: string | null }; votes: Vote[]; serverNow: string };
const label = (c: Choice) => c === 'girl' ? 'Niña' : 'Niño';
const date = (v: string) => DateTime.fromISO(v).setZone('America/Argentina/Buenos_Aires').toFormat("dd/MM/yyyy 'a las' HH:mm");
export function Admin() {
  const [data, setData] = useState<Data | null>(null);
  const [login, setLogin] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [schedule, setSchedule] = useState('');
  const [result, setResult] = useState<Choice | ''>('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Choice | null>(null);
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  async function load(initial = false) {
    try {
      const d = await api<Data>('/admin'); setData(d); setLogin(false); setOffset(new Date(d.serverNow).getTime()-Date.now());
      if (initial) { setSchedule(d.event.scheduled_at ? DateTime.fromISO(d.event.scheduled_at).setZone('America/Argentina/Buenos_Aires').toFormat("yyyy-MM-dd'T'HH:mm") : ''); setResult(d.event.result ?? ''); }
    } catch (e) {
      setData(null); setLogin(true);
      if (!initial) setError((e as Error).message);
    }
  }
  useEffect(() => { void load(true); const t = setInterval(() => { setNow(Date.now()); }, 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!data) return;
    const refresh = () => { void load(); };
    const events = new EventSource('/api/events');
    events.addEventListener('change', refresh);
    events.onopen = refresh;
    const poll = setInterval(refresh, 10000);
    window.addEventListener('focus', refresh);
    return () => { events.close(); clearInterval(poll); window.removeEventListener('focus', refresh); };
  }, [!!data]);
  useEffect(() => { if (confirm) dialogRef.current?.showModal(); else dialogRef.current?.close(); }, [confirm]);
  async function action(fn: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const closed = !!data?.event.published_at || !!(data?.event.scheduled_at && new Date(data.event.scheduled_at).getTime() <= now + offset);
  const voteCounts = { girl: 0, boy: 0 };
  data?.votes.forEach(vote => { voteCounts[vote.choice]++; });
  const missing = !data ? '' : data.event.published_at ? 'La revelación ya fue publicada.' : !data.event.scheduled_at ? 'Primero configurá una fecha.' : !closed ? 'Esperá a que llegue el horario programado.' : !data.event.result ? 'Primero guardá el resultado real.' : '';
  return <div className="admin-shell"><header className="site-header"><a className="brand" href="/"><span className="brand-flower">✿</span> un amor chiquito</a><span>Solo para los papás</span></header><main className="admin-main">
    <span className="section-kicker">DANIELA & LUCIANO</span><h1>La sorpresa, entre nosotros.</h1>
    {error && <p className="notice error" role="alert">{error}</p>}{message && <p className="notice success" role="status">{message}</p>}
    {login ? <form className="admin-card login" onSubmit={e => { e.preventDefault(); void action(async () => { await api('/admin/login', { username, password }); setPassword(''); window.history.replaceState({}, '', '/admin'); await load(true); }); }}><h2>Bienvenidos, papás</h2><p>Ingresen para preparar el gran momento.</p><label className="field">Usuario<input required autoComplete="username" value={username} onChange={e => setUsername(e.target.value)}/></label><label className="field">Contraseña<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label><button className="button primary" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</button></form> : !data ? <p role="status">Verificando sesión…</p> : <>
      <div className="admin-toolbar"><p>Panel privado · todos los horarios en Argentina</p><button className="text-button" disabled={busy} onClick={() => void action(async () => { await api('/admin/logout', {}); setData(null); setLogin(true); window.history.replaceState({}, '', '/admin/login'); })}>Cerrar sesión</button></div>
      <VoteResults counts={voteCounts} closed={closed} />
      <div className="admin-grid"><form className="admin-card" onSubmit={e => { e.preventDefault(); void action(async () => { await api('/admin/schedule', { localDate: schedule || null }, 'PUT'); setMessage('Fecha guardada. Las páginas abiertas se actualizarán.'); await load(true); }); }}><h2>El gran día</h2><p>Podés cambiar la fecha hasta que llegue el horario vigente.</p><label className="field">Fecha y hora argentina<input type="datetime-local" disabled={closed || busy} value={schedule} onChange={e => setSchedule(e.target.value)}/></label><p className="muted">Dejá el campo vacío para mantener el evento sin fecha.</p><button className="button secondary" disabled={closed || busy}>Guardar fecha</button>{closed && <p>La fecha quedó cerrada.</p>}</form>
        <form className="admin-card" onSubmit={e => { e.preventDefault(); void action(async () => { await api('/admin/result', { result }, 'PUT'); setMessage('Resultado guardado en privado. Todavía no fue publicado.'); await load(true); }); }}><h2>Nuestro secreto</h2><p>Guardar el resultado no lo publica. Podés corregirlo antes de la revelación.</p><fieldset className="admin-results" disabled={!!data.event.published_at || busy}><legend>Resultado real</legend>{(['girl','boy'] as const).map(c => <label key={c}><input type="radio" name="result" required checked={result === c} onChange={() => setResult(c)}/> {label(c)}</label>)}</fieldset><p>Guardado: <strong>{data.event.result ? label(data.event.result) : 'Todavía sin resultado'}</strong></p><button className="button secondary" disabled={!!data.event.published_at || !result || busy}>Guardar en privado</button></form>
      </div>
      <section className="admin-card publish"><div><span className="section-kicker">EL MOMENTO MÁS ESPERADO</span><h2>{data.event.published_at ? '¡La sorpresa ya se compartió!' : '¿Listos para contarlo?'}</h2><p>{data.event.published_at ? `Publicado el ${date(data.event.published_at)}.` : 'La confirmación publica el resultado para todos y no se puede deshacer.'}</p>{missing && <p id="publish-condition">{missing}</p>}</div><button className="button primary" aria-describedby={missing ? 'publish-condition' : undefined} disabled={!!missing || busy} onClick={() => setConfirm(data.event.result)}>Revelar ahora</button></section>
      <section className="admin-card"><div className="votes-heading"><h2>Las predicciones</h2><span>{data.votes.length} en total · Niña: {data.votes.filter(v => v.choice === 'girl').length} · Niño: {data.votes.filter(v => v.choice === 'boy').length}</span></div>{!data.votes.length ? <p>Todavía no hay predicciones. ¡Compartí la invitación!</p> : <div className="table-scroll"><table><thead><tr><th>Quién</th><th>Predicción</th><th>Mensaje</th><th>Enviada · hora argentina</th></tr></thead><tbody>{data.votes.map((v, i) => <tr key={i}><td>{v.name ?? 'Anónimo'}</td><td><span className={`vote-badge ${v.choice}`}>{label(v.choice)}</span></td><td className="vote-comment">{v.comment || '—'}</td><td>{date(v.created_at)}{v.updated_at !== v.created_at && <small>Corregida: {date(v.updated_at)}</small>}</td></tr>)}</tbody></table></div>}</section>
    </>}
    <dialog ref={dialogRef} onCancel={() => setConfirm(null)} className="confirm-dialog"><h2>¿Compartimos la sorpresa?</h2><p>Se va a revelar para todos: <strong>¡Es {confirm === 'girl' ? 'una niña' : 'un niño'}!</strong></p><p>Esta publicación no se puede deshacer.</p><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={() => setConfirm(null)}>Todavía no</button><button className="button primary" disabled={busy} onClick={() => void action(async () => { try { await api('/admin/reveal', { confirmedResult: confirm }); setMessage('¡Revelación publicada!'); } finally { setConfirm(null); await load(true); } })}>{busy ? 'Publicando…' : 'Sí, revelar ahora'}</button></div></dialog>
  </main><footer><a href="/">Volver a la invitación</a></footer></div>;
}
