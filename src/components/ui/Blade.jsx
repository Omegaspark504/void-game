import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { uiSound } from './uiSound';

// Shared layout for every secondary screen (hangar, records, settings, controls,
// game over): a dark slanted blade slides in from one side with the big italic
// title of the main menu, so they all read as one family without boxed panels.
export default function Blade({ side = 'left', title, tag, onBack, width = 560, tone, className = '', children }) {
  return (
    <div className={`screen blade-screen ${side} ${tone ? `tone-${tone}` : ''} ${className} ui-interactive`} style={{ '--w': `${width}px` }}>
      <div className="blade-band" />
      <div className="blade-body">
        <header className="blade-head">
          {onBack && (
            <button className="back-btn" onClick={onBack} aria-label="Back" {...uiSound}>
              <ChevronLeft size={20} strokeWidth={2.2} />
            </button>
          )}
          <h2 className="blade-title">{title}</h2>
          {tag && <div className="blade-tag">{tag}</div>}
          <i className="blade-rule" />
        </header>
        <div className="blade-content">{children}</div>
      </div>
    </div>
  );
}

// Numbers that roll up from zero when a screen opens.
export function useCountUp(target, ms = 900, delay = 150) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf;
    const t0 = performance.now() + delay;
    const step = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      setV(Math.round(target * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, delay]);
  return v;
}

// HUD-style segmented meter whose cells light up one after another.
export function SegBar({ ratio, cells = 12, delay = 0 }) {
  const on = Math.max(1, Math.round(Math.min(1, ratio) * cells));
  return (
    <div className="seg-bar">
      {Array.from({ length: cells }, (_, k) => (
        <i key={k} className={k < on ? 'on' : ''} style={k < on ? { animationDelay: `${delay + k * 0.03}s` } : undefined} />
      ))}
    </div>
  );
}
