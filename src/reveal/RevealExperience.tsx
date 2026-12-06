import { useEffect, useRef, type CSSProperties } from 'react';
import { Bear } from '../Art';
import { Confetti } from '../Confetti';
import { RevealDecorations } from './RevealDecorations';
import { type BabyResult, REVEAL_TIMINGS } from './sequence';
import { useReducedMotion, useRevealSequence } from './useRevealSequence';
import './reveal.css';

export function PredictionResult({ prediction, result }: { prediction?: BabyResult; result: BabyResult }) {
  if (!prediction) return null;
  return <p className="reveal-prediction">{prediction === result ? '¡Acertaste! Tu intuición no falló.' : '¡Qué hermosa sorpresa!'}</p>;
}

export function RevealWaiting() {
  return <div className="reveal-waiting">
    <RevealDecorations celebrating={false} />
    <div className="reveal-waiting-bear"><Bear /></div>
    <p className="section-kicker">¿NENE O NENA?</p>
    <p>Una dulce sorpresa está por llegar…</p>
    <small>Estamos esperando a que Daniela y Luciano hagan la revelación.<br/>Quedate por acá. La sorpresa va a aparecer automáticamente.</small>
  </div>;
}

export function RevealExperience({ result, publishedAt, clockOffset = 0, prediction, reducedMotion = false }: {
  result: BabyResult; publishedAt: string; clockOffset?: number; prediction?: BabyResult; reducedMotion?: boolean;
}) {
  const reduced = useReducedMotion(reducedMotion);
  const { phase, elapsed, countdown } = useRevealSequence(publishedAt, clockOffset, reduced);
  const ref = useRef<HTMLElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const shown = phase === 'revealing' || phase === 'celebrating' || phase === 'completed';
  const colored = phase !== 'countdown';
  const entryElapsed = useRef(elapsed);
  const celebratingAt = useRef<number | null>(null);
  if (phase === 'celebrating' && celebratingAt.current === null) celebratingAt.current = elapsed;
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: 'instant', block: 'start' });
    ref.current?.focus({ preventScroll: true });
  }, [publishedAt]);
  useEffect(() => {
    if (shown) resultRef.current?.focus({ preventScroll: true });
  }, [shown]);
  // Negative CSS delays let late arrivals join a running entrance instead of replaying it.
  const style = {
    '--entrance-delay': `-${Math.max(0, entryElapsed.current - REVEAL_TIMINGS.burst) / 1000}s`,
    '--celebration-offset': `-${Math.max(0, (celebratingAt.current ?? elapsed) - REVEAL_TIMINGS.revealing) / 1000}s`,
  } as CSSProperties;
  return <section ref={ref} tabIndex={-1} aria-label="La revelación de Daniela y Luciano" className={`reveal-experience phase-${phase} ${colored ? `theme-${result}` : 'theme-neutral'} ${reduced ? 'motion-reduced' : ''}`} style={style} data-phase={phase}>
    <div className="reveal-color-wash" aria-hidden="true" />
    <RevealDecorations celebrating={!reduced && phase === 'celebrating'} />
    {!reduced && colored && phase !== 'completed' && <Confetti result={result} elapsedMs={elapsed} />}
    {phase === 'burst' && !reduced && <div className="reveal-soft-glow" aria-hidden="true" />}
    <div className="reveal-stage">
      <p className="reveal-overline">DANIELA & LUCIANO</p>
      {!shown ? <div className="reveal-suspense">
        <p className="reveal-caption">El gran momento está por llegar…</p>
        {phase === 'countdown' && <div className="reveal-countdown" key={countdown} role="status" aria-label={`Cuenta regresiva: ${countdown}`}>{countdown}</div>}
        <p className="reveal-whisper">Una pequeña sorpresa. Un amor enorme.</p>
      </div> : <div className="reveal-result-content" role="status" aria-live="polite" aria-atomic="true">
        <p className="reveal-caption">La espera más linda llegó a su fin</p>
        <h1 className="reveal-answer" ref={resultRef} tabIndex={-1}>¡Es {result === 'girl' ? 'una nena' : 'un nene'}!</h1>
        <p className="reveal-love">¡Una nueva historia de amor comienza!</p>
        <p className="reveal-congratulations">Felicitaciones, Daniela y Luciano.<br/>Gracias por dejarnos ser parte de este momento.</p>
        {phase === 'completed' && <PredictionResult prediction={prediction} result={result} />}
      </div>}
      <span className="reveal-footnote">HECHO CON AMOR · PARA NUESTRA GENTE</span>
    </div>
  </section>;
}
