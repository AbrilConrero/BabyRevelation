import { useState } from 'react';
import { RevealExperience, RevealWaiting } from './RevealExperience';
import type { BabyResult } from './sequence';

export default function RevealDemo() {
  const [result, setResult] = useState<BabyResult>('girl');
  const [prediction, setPrediction] = useState('none');
  const [reduced, setReduced] = useState(false);
  const [run, setRun] = useState({ id: 0, publishedAt: null as string | null });
  const start = (elapsed = 0) => setRun(previous => ({ id: previous.id + 1, publishedAt: new Date(Date.now() - elapsed).toISOString() }));
  const choice = prediction === 'none' ? undefined : prediction === 'correct' ? result : result === 'girl' ? 'boy' : 'girl';
  return <>
    <div className="reveal-demo">
      <h1>Demo de la revelación</h1>
      <p>Vista local con datos simulados. No consulta ni modifica el evento real.</p>
      <div className="reveal-demo-controls">
        <label>Resultado <select value={result} onChange={e => { setResult(e.target.value as BabyResult); setRun(previous => ({id:previous.id+1,publishedAt:null})); }}><option value="girl">Nena</option><option value="boy">Nene</option></select></label>
        <label>Predicción <select value={prediction} onChange={e => setPrediction(e.target.value)}><option value="none">Sin predicción</option><option value="correct">Acertada</option><option value="incorrect">Incorrecta</option></select></label>
        <label><input type="checkbox" checked={reduced} onChange={e => setReduced(e.target.checked)} />Movimiento reducido</label>
        <button onClick={() => setRun(previous => ({id:previous.id+1,publishedAt:null}))}>Espera</button>
        <button onClick={() => start()}>Reiniciar · 3, 2, 1</button>
        <button onClick={() => start(3100)}>Explosión</button>
        <button onClick={() => start(4100)}>Resultado</button>
        <button onClick={() => start(6100)}>Celebración</button>
        <button onClick={() => start(12000)}>Final</button>
      </div>
    </div>
    {run.publishedAt ? <RevealExperience key={run.id} publishedAt={run.publishedAt} result={result} prediction={choice} reducedMotion={reduced} /> : <RevealWaiting />}
  </>;
}
