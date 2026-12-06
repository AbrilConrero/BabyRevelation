import { useEffect, useRef } from 'react';
import { CONFETTI_CUES, REVEAL_COLORS, REVEAL_TIMINGS, type BabyResult } from './reveal/sequence';

type Particle = {
  x: number; y: number; vx: number; vy: number;
  angle: number; spin: number; size: number; color: string; round: boolean;
};

export function Confetti({ result, elapsedMs = 3000 }: { result: BabyResult; elapsedMs?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const entryElapsed = useRef(elapsedMs);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!canvas || !context || motion.matches) return;

    const colors = REVEAL_COLORS[result];
    let width = window.innerWidth;
    let height = window.innerHeight;
    let frame = 0;
    let previous = 0;
    let elapsed = entryElapsed.current / 1000;
    const started = performance.now();
    let cue = CONFETTI_CUES.findIndex(time => time >= entryElapsed.current - 250);
    if (cue === -1) cue = CONFETTI_CUES.length;
    const particles: Particle[] = [];
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const burst = (center: boolean) => {
      for (const side of [-1, 1]) {
        const amount = width < 600 ? 30 : 50;
        const fade = Math.max(0.25, 1 - elapsed / 15);
        for (let i = 0; i < amount * (center ? 1.6 : fade); i++) {
          particles.push({
            x: center ? width * 0.5 : side === -1 ? width * 0.04 : width * 0.96,
            y: height * (center ? 0.48 : 0.78),
            vx: -side * (80 + Math.random() * Math.min(width * 0.65, 600)),
            vy: -(height * 0.55 + Math.random() * 400),
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 14,
            size: 5 + Math.random() * 7,
            color: colors[Math.floor(Math.random() * colors.length)],
            round: Math.random() < 0.2,
          });
        }
      }
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, width, height);
    };
    const animate = (time: number) => {
      const dt = previous ? Math.min((time - previous) / 1000, 0.04) : 0;
      previous = time;
      elapsed = (entryElapsed.current + time - started) / 1000;
      context.clearRect(0, 0, width, height);
      if (cue < CONFETTI_CUES.length && elapsed * 1000 >= CONFETTI_CUES[cue]) {
        // Skip missed bursts after a background tab resumes instead of firing them all together.
        if (elapsed * 1000 - CONFETTI_CUES[cue] < 400) burst(cue === 0);
        cue++;
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= Math.exp(-0.65 * dt);
        p.vy += 430 * dt;
        p.x += (p.vx + Math.sin(elapsed * 3 + p.spin) * 25) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        if (p.y > height + 30 && p.vy > 0) { particles.splice(i, 1); continue; }
        context.save();
        context.globalAlpha = Math.min(1, Math.max(0, (REVEAL_TIMINGS.completed / 1000 - elapsed) / 2));
        context.translate(p.x, p.y);
        context.rotate(p.angle);
        context.scale(1, Math.cos(p.angle * 1.5));
        context.fillStyle = p.color;
        if (p.round) { context.beginPath(); context.arc(0, 0, p.size / 2, 0, Math.PI * 2); context.fill(); }
        else context.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        context.restore();
      }
      if (elapsed * 1000 < REVEAL_TIMINGS.completed && (particles.length || cue < CONFETTI_CUES.length)) frame = requestAnimationFrame(animate);
      else stop();
    };
    resize();
    window.addEventListener('resize', resize);
    motion.addEventListener('change', stop);
    frame = requestAnimationFrame(animate);
    return () => {
      stop();
      window.removeEventListener('resize', resize);
      motion.removeEventListener('change', stop);
    };
  }, [result]);

  return <canvas ref={canvasRef} className="celebration-confetti" aria-hidden="true" />;
}
