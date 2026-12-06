import { useEffect, useRef } from 'react';

type Particle = {
  x: number; y: number; vx: number; vy: number;
  angle: number; spin: number; size: number; color: string; round: boolean;
};

export function Confetti({ result }: { result: 'girl' | 'boy' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!canvas || !context || motion.matches) return;

    const colors = result === 'girl'
      ? ['#d87c9e', '#edafc5', '#f7d5e1', '#d4ac56', '#fff4d6']
      : ['#538eaf', '#95c8df', '#c4e5ef', '#d4ac56', '#fff4d6'];
    let width = window.innerWidth;
    let height = window.innerHeight;
    let frame = 0;
    let previous = 0;
    let elapsed = 0;
    let bursts = 0;
    const particles: Particle[] = [];
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const burst = () => {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 85; i++) {
          particles.push({
            x: side === -1 ? width * 0.08 : width * 0.92,
            y: height * 0.72,
            vx: -side * (100 + Math.random() * Math.min(width * 0.65, 600)),
            vy: -(height * 0.55 + Math.random() * 400),
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 14,
            size: 5 + Math.random() * 7,
            color: colors[Math.floor(Math.random() * colors.length)],
            round: Math.random() < 0.2,
          });
        }
      }
      bursts++;
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, width, height);
    };
    const animate = (time: number) => {
      const dt = previous ? Math.min((time - previous) / 1000, 0.04) : 0;
      previous = time;
      elapsed += dt;
      context.clearRect(0, 0, width, height);
      if (bursts < 3 && elapsed >= bursts * 0.65) burst();
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= Math.exp(-0.65 * dt);
        p.vy += 430 * dt;
        p.x += (p.vx + Math.sin(elapsed * 3 + p.spin) * 25) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        if (p.y > height + 30 && p.vy > 0) { particles.splice(i, 1); continue; }
        context.save();
        context.globalAlpha = Math.min(1, Math.max(0, 8 - elapsed));
        context.translate(p.x, p.y);
        context.rotate(p.angle);
        context.scale(1, Math.cos(p.angle * 1.5));
        context.fillStyle = p.color;
        if (p.round) { context.beginPath(); context.arc(0, 0, p.size / 2, 0, Math.PI * 2); context.fill(); }
        else context.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        context.restore();
      }
      if (elapsed < 8 && (particles.length || bursts < 3)) frame = requestAnimationFrame(animate);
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
