import { useEffect, useRef, useState } from 'react';
import { Zap, Crosshair, Flame, ShieldPlus, Shield, Magnet, Gauge, Target, Sparkles } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { chooseUpgrade } from '../../systems/simulation';
import { RARITY, UPGRADES } from '../../systems/UpgradeSystem';
import { audio } from '../../systems/AudioSystem';
import { UPGRADE_ICONS } from './icons';

const Icons = { Zap, Crosshair, Flame, ShieldPlus, Shield, Magnet, Gauge, Target, Sparkles };

// Loadout-style picker: the three badges hang on a slanted strip, the focused one grows
// and glows, and a single detail readout below shows what it does. Hover, arrows / A D
// or the number keys to look; click, Enter / Space or the number key to take it.
export default function UpgradeSelection() {
  const offers = useGameStore((s) => s.upgradeOffers);
  const takeUpgrade = useGameStore((s) => s.takeUpgrade);
  const [picked, setPicked] = useState(null);
  const [focus, setFocus] = useState(0);
  useEffect(() => { setPicked(null); setFocus(0); }, [offers]);

  const pickRef = useRef(null);
  const pick = (i) => {
    const o = offers[i];
    if (!o || picked !== null) return;
    setFocus(i);
    setPicked(i);
    audio.play('powerup', { rate: 1.1 });
    setTimeout(() => {
      takeUpgrade({ id: o.id, rarity: o.rarity, value: o.value });
      chooseUpgrade(o);
    }, 620);
  };
  pickRef.current = pick;
  const focusRef = useRef(0);
  focusRef.current = focus;

  const look = (i) => {
    if (picked !== null || i === focus) return;
    setFocus(i);
    audio.play('uiHover');
  };

  useEffect(() => {
    const onKey = (e) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= offers.length) { pickRef.current(n - 1); return; }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') setFocus((f) => (f + offers.length - 1) % offers.length);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') setFocus((f) => (f + 1) % offers.length);
      else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); pickRef.current(focusRef.current); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [offers]);

  const cur = offers[focus];
  if (!cur) return null;
  const max = UPGRADES[cur.id]?.maxStacks ?? 1;

  return (
    <div className={`screen upgrade-screen ui-interactive ${picked !== null ? 'is-picking' : ''}`}>
      <div className="up-band" aria-hidden="true" />
      <h2 className="up-title">CHOOSE AN UPGRADE</h2>

      <div className="up-row">
        {offers.map((o, i) => {
          const art = UPGRADE_ICONS[o.id];
          const Icon = Icons[o.icon] || Icons.Sparkles;
          const state = picked === i ? 'picked' : picked !== null ? 'gone' : focus === i ? 'focus' : 'idle';
          return (
            <button key={o.id} type="button" className={`up-slot ${o.rarity} ${state}`}
              style={{ '--glow': art?.glow ?? '#94a3b8', animationDelay: `${0.18 + i * 0.09}s` }}
              onMouseEnter={() => look(i)} onFocus={() => look(i)} onClick={() => pick(i)}
              aria-label={`${o.name}, ${RARITY[o.rarity].label}`}>
              <span className="up-rarity">{RARITY[o.rarity].label}</span>
              <span className="up-orbit" aria-hidden="true" />
              {o.rarity === 'epic' && <span className="up-orbit outer" aria-hidden="true" />}
              <span className="up-halo" aria-hidden="true" />
              {art ? <img className="up-badge" src={art.src} alt="" draggable={false} /> : <span className="up-badge fallback"><Icon size={56} strokeWidth={1.5} /></span>}
              <kbd className="up-key">{i + 1}</kbd>
            </button>
          );
        })}
      </div>

      <div key={cur.id} className={`up-detail ${cur.rarity}`}>
        <div className="up-name">{cur.name}</div>
        <i className="up-rule" />
        <div className="up-desc">{cur.description}</div>
        <div className="up-levels" aria-label={`Level ${cur.stacks + 1} of ${max}`}>
          {Array.from({ length: max }, (_, k) => (
            <i key={k} className={k < cur.stacks ? 'have' : k === cur.stacks ? 'next' : ''} />
          ))}
          <span>{cur.stacks > 0 ? `LV ${cur.stacks} → ${cur.stacks + 1}` : 'NEW'}</span>
        </div>
      </div>
    </div>
  );
}
