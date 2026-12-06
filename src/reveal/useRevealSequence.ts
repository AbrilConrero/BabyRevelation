import { useEffect, useRef, useState } from 'react';
import { REVEAL_TIMINGS, sequenceFrame } from './sequence';

export function useReducedMotion(forced = false) {
  const [preferred, setPreferred] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPreferred(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, []);
  return forced || preferred;
}

export function useRevealSequence(publishedAt: string | null, clockOffset: number, reduced: boolean) {
  const [now, setNow] = useState(Date.now);
  const progress = useRef({ publishedAt, elapsed: 0 });
  const frame = sequenceFrame(publishedAt, Math.max(now, Date.now()) + clockOffset, reduced);
  if (progress.current.publishedAt !== publishedAt) progress.current = { publishedAt, elapsed: 0 };
  // Clock corrections and duplicate snapshots must never rewind an active sequence.
  progress.current.elapsed = Math.max(progress.current.elapsed, frame.elapsed, reduced && publishedAt ? REVEAL_TIMINGS.completed : 0);
  const current = sequenceFrame(publishedAt, (publishedAt ? Date.parse(publishedAt) : 0) + progress.current.elapsed, reduced);
  useEffect(() => {
    if (!publishedAt || current.phase === 'completed') return;
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 100);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [publishedAt, current.phase === 'completed']);
  return current;
}
