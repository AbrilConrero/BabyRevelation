import type { CSSProperties } from 'react';

export function Heart() {
  return <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M16 28S2 19 2 10a7 7 0 0 1 14-2 7 7 0 0 1 14 2c0 9-14 18-14 18Z" /></svg>;
}

export function RevealDecorations({ celebrating }: { celebrating: boolean }) {
  return <div className={`reveal-decorations ${celebrating ? 'is-celebrating' : ''}`} aria-hidden="true">
    {Array.from({ length: 12 }, (_, i) => <span className={`reveal-mote ${i % 3 === 0 ? 'is-heart' : 'is-spark'}`} key={`m${i}`} style={{ '--x': `${7 + (i * 29) % 88}%`, '--y': `${10 + (i * 17) % 78}%`, '--delay': `${-i * 0.7}s`, '--duration': `${4 + i % 4}s` } as CSSProperties}>
      {i % 3 === 0 ? <Heart /> : <svg viewBox="0 0 24 24"><path d="m12 0 2.5 9.5L24 12l-9.5 2.5L12 24l-2.5-9.5L0 12l9.5-2.5Z" fill="currentColor" /></svg>}
    </span>)}
    {celebrating && Array.from({ length: 8 }, (_, i) => <div className="reveal-balloon-track" key={`b${i}`} style={{ '--x': `${i < 4 ? 3 + i * 5 : 77 + (i - 4) * 5}%`, '--delay': `${(i % 4) * 0.38}s`, '--duration': `${4 + (i % 3) * 0.45}s`, '--size': `${42 + (i % 3) * 13}px` } as CSSProperties}>
      <svg className="reveal-floating-balloon" viewBox="0 0 80 150"><ellipse cx="40" cy="42" rx="31" ry="39" fill="currentColor" /><path d="M24 17Q13 27 17 42" fill="none" stroke="#fff" strokeWidth="4" opacity=".6" strokeLinecap="round"/><path d="m40 80-5 7h10Z" fill="currentColor"/><path d="M40 86c-22 20 20 32 0 63" stroke="#c2ad8c" fill="none"/></svg>
    </div>)}
  </div>;
}
