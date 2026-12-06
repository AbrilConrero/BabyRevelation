export type BabyResult = 'girl' | 'boy';
export type RevealPhase = 'waiting' | 'countdown' | 'burst' | 'revealing' | 'celebrating' | 'completed';

// All times are measured from the server's publishedAt, in milliseconds.
export const REVEAL_TIMINGS = { countdown: 3000, burst: 4000, revealing: 6000, completed: 11500 } as const;
export const REVEAL_COLORS = {
  girl: ['#FCE7F3', '#F9A8D4', '#dc88ad', '#bb668d', '#D4A84F'],
  boy: ['#EFF6FF', '#BAE6FD', '#93C5FD', '#659dc5', '#D4A84F'],
} as const;
export const CONFETTI_CUES = [3000, 3300, 4200, 6000, 7200, 8500, 9800] as const;

export function sequenceFrame(publishedAt: string | null, serverNow: number, reduced = false) {
  const start = publishedAt ? Date.parse(publishedAt) : NaN;
  if (!Number.isFinite(start)) return { phase: 'waiting' as RevealPhase, elapsed: 0, countdown: 3 };
  const elapsed = Math.max(0, serverNow - start);
  const phase: RevealPhase = reduced ? 'completed'
    : elapsed < REVEAL_TIMINGS.countdown ? 'countdown'
    : elapsed < REVEAL_TIMINGS.burst ? 'burst'
    : elapsed < REVEAL_TIMINGS.revealing ? 'revealing'
    : elapsed < REVEAL_TIMINGS.completed ? 'celebrating' : 'completed';
  return { phase, elapsed, countdown: Math.max(1, 3 - Math.floor(elapsed / 1000)) };
}
