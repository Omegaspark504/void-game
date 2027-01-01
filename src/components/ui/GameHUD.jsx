import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { hudEls } from '../../systems/hudBridge';
import { input } from '../../systems/input';
import { COMBO, SHIPS, PLAYER_SHIP_ID } from '../../config/gameConfig';
import { tierIndex } from '../../systems/ScoreSystem';
import { NOVA_ICON } from './icons';

// Slanted vitals bar: fill plus a white "ghost" that trails behind on damage.
// Card bar: a bevelled frame with a textured fill, a white "ghost" that trails behind on
// damage, and the value printed in the middle.
function CardBar({ kind, value, max, rowRef, warn, offline }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div ref={rowRef} className={`sc-bar ${kind} ${warn ? 'warn' : ''} ${offline ? 'offline' : ''}`}>
      <div className="sc-well">
        <div className="sc-run">
          <em style={{ width: `${pct}%` }} />
          <i style={{ width: `${pct}%` }} />
        </div>
      </div>
      <span className="sc-val">{offline ? 'OFFLINE' : <>{Math.ceil(value)}<small>/{Math.round(max)}</small></>}</span>
    </div>
  );
}

// Counts the displayed score toward the real score for a satisfying roll-up.
function useRollingNumber(target) {
  const [shown, setShown] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    let raf;
    const step = () => {
      const diff = target - cur.current;
      if (Math.abs(diff) < 1) { cur.current = target; setShown(target); return; }
      cur.current += diff * 0.18;
      setShown(Math.round(cur.current));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

// TOP-LEFT: pause, wave, score
function MissionStatus() {
  const score = useGameStore((s) => s.hud.score);
  const wave = useGameStore((s) => s.hud.wave);
  const togglePause = useGameStore((s) => s.togglePause);
  const shown = useRollingNumber(score);
  const [bump, setBump] = useState(0);
  const prev = useRef(score);
  useEffect(() => {
    if (score > prev.current) setBump((b) => b + 1);
    prev.current = score;
  }, [score]);
  return (
    <section ref={(el) => (hudEls.mission = el)} className="hud-block hud-mission" aria-label="Mission status">
      <div className="mission-row">
        <button type="button" className="pause-btn ui-interactive" aria-label="Pause game" onClick={() => togglePause()}>
          <span className="unslant"><i /><i /></span>
        </button>
        <div className="red-slash" aria-hidden="true" />
        <div className="mission-text">
          <span className="m-label">SCORE</span>
          <span key={bump} className="m-score">{shown.toLocaleString()}</span>
          <div className="m-waverow">
            <span className="m-wlabel">WAVE</span>
            <span key={wave} className="m-wave">{String(wave).padStart(2, '0')}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

// MID-LEFT: chain multiplier. Big number that heats up from mustard to white-hot,
// pips counting kills to the next tier, and a draining timer. When the chain breaks
// the last multiplier is struck through in red and drops away.
const fmtMult = (m) => (Number.isInteger(m) ? String(m) : m.toFixed(1));
function ComboMeter() {
  const combo = useGameStore((s) => s.hud.combo);
  const mult = useGameStore((s) => s.hud.multiplier);
  const comboTime = useGameStore((s) => s.hud.comboTime);
  const comboWindow = useGameStore((s) => s.hud.comboWindow);
  const score = useGameStore((s) => s.hud.score);
  const [lost, setLost] = useState(null);
  const last = useRef({ combo: 0, mult: 1 });
  useEffect(() => {
    const was = last.current;
    last.current = { combo, mult };
    if (combo < was.combo && was.mult > 1 && mult < was.mult && score > 0) { // score 0 = a fresh run, not a break
      setLost({ mult: was.mult, id: performance.now() });
      const t = setTimeout(() => setLost(null), 900);
      return () => clearTimeout(t);
    }
    if (combo > was.combo) setLost(null);
    return undefined;
  }, [combo, mult]); // eslint-disable-line react-hooks/exhaustive-deps

  const ti = tierIndex(combo);
  const top = ti >= COMBO.tiers.length - 1;
  const from = COMBO.tiers[ti][0];
  const to = top ? from : COMBO.tiers[ti + 1][0];
  const need = Math.min(8, to - from);
  const have = top ? need : combo - from;
  const heat = mult >= 5 ? 4 : mult >= 3 ? 3 : mult >= 2 ? 2 : 1;
  const frac = comboWindow > 0 ? Math.min(1, comboTime / comboWindow) : 0;
  const show = combo > 0 || lost;
  const num = fmtMult(lost ? lost.mult : mult);
  const label = lost ? (combo > 0 ? 'CHAIN CUT' : 'CHAIN LOST') : top ? 'MAX CHAIN' : 'CHAIN';
  return (
    <section className={`hud-block hud-combo heat-${heat} ${show ? 'on' : ''} ${lost ? 'lost' : ''} ${frac < 0.3 && combo > 0 && !lost ? 'ending' : ''}`} aria-label={`Chain multiplier times ${num}`}>
      <div className="cm-plate" aria-hidden="true" />
      <div className="cm-main">
        {lost ? (
          // the multiplier shatters: top and bottom halves fly apart
          <div key={lost.id} className="cm-mult broken" aria-hidden="true">
            <span className="cm-half top"><span className="cm-x">×</span>{num}</span>
            <span className="cm-half bottom"><span className="cm-x">×</span>{num}</span>
          </div>
        ) : (
          <div key={mult} className="cm-mult" aria-hidden="true">
            <span className="cm-ghost c"><span className="cm-x">×</span>{num}</span>
            <span className="cm-ghost r"><span className="cm-x">×</span>{num}</span>
            <span className="cm-face"><span className="cm-x">×</span>{num}</span>
            <i className="cm-lines" />
            <i className="cm-flash" />
          </div>
        )}
        <div className="cm-side">
          <div className="cm-count"><b key={combo}>{combo}</b><span>{label}</span></div>
          <div className="cm-pips">
            {Array.from({ length: need }, (_, k) => <i key={k} className={k < have ? 'on' : ''} />)}
          </div>
        </div>
      </div>
      <div className="cm-timer"><i style={{ transform: `scaleX(${lost ? 0 : frac})` }} /></div>
    </section>
  );
}

// TOP-CENTRE: the Elite's health, during elite fights
function BossGauge() {
  const boss = useGameStore((s) => s.hud.boss);
  if (!boss) return null;
  return (
    <section className="hud-block hud-boss" aria-label="Elite health">
      <div className={`boss-gauge ${boss.phase2 ? 'enraged' : ''}`}>
        <div className="boss-name">
          <span>ELITE DREADNOUGHT</span>
          <span>{boss.state === 'enter' ? 'APPROACHING' : boss.phase2 ? 'ENRAGED' : `${Math.ceil(boss.hp * 100)}%`}</span>
        </div>
        <div className="boss-track"><i style={{ width: `${boss.hp * 100}%` }} /></div>
      </div>
    </section>
  );
}

// TOP-CENTRE: nitro. A thick glowing arc with square ends: blue while it fills, gold
// while boosting, red when low. It flashes on refuel and breathes when full.
const ARC = 'M 14 14 Q 230 38 446 14';
function Nitro() {
  const boost = useGameStore((s) => s.hud.boost);
  const boosting = useGameStore((s) => s.hud.boosting);
  const pct = Math.max(0, Math.min(100, boost));
  const cls = `hud-block hud-nitro ${boosting ? 'on' : ''} ${pct < 20 ? 'low' : ''} ${pct >= 99.5 ? 'full' : ''}`;
  const dash = `${pct} 100`;
  return (
    <section className={cls} aria-label={`Nitro ${Math.round(pct)} percent`}>
      <div ref={(el) => (hudEls.energy = el)} className="nt-bar">
        <svg viewBox="0 0 460 52" aria-hidden="true">
          <defs>
            <linearGradient id="nt-blue" gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="446" y2="0">
              <stop offset="0" stopColor="#2563eb" stopOpacity="0.8" /><stop offset="0.55" stopColor="#3b82f6" /><stop offset="0.85" stopColor="#60a5fa" /><stop offset="1" stopColor="#e0f2fe" />
            </linearGradient>
            <linearGradient id="nt-gold" gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="446" y2="0">
              <stop offset="0" stopColor="#c2410c" /><stop offset="0.5" stopColor="#f59e0b" /><stop offset="0.85" stopColor="#fde047" /><stop offset="1" stopColor="#fffbe6" />
            </linearGradient>
            <linearGradient id="nt-red" gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="446" y2="0">
              <stop offset="0" stopColor="#991b1b" stopOpacity="0.8" /><stop offset="1" stopColor="#f87171" />
            </linearGradient>
          </defs>
          <path d={ARC} className="nt-track" />
          {pct > 0.5 && <>
            <path d={ARC} pathLength="100" strokeDasharray={dash} className="nt-glow" />
            <path d={ARC} pathLength="100" strokeDasharray={dash} className="nt-fill" />
          </>}
        </svg>
      </div>
    </section>
  );
}

// TOP-RIGHT: circular radar. Static rings/axes/ship chevron are SVG; contacts and the
// sweep are drawn each frame onto the canvas by HudBridge.
const RADAR_TICKS = Array.from({ length: 12 }, (_, i) => i);
function Radar() {
  return (
    <aside className="hud-block hud-radar" aria-label="Radar">
      <div className="radar-face">
      <canvas ref={(el) => (hudEls.radar = el)} width={352} height={352} />
      <svg viewBox="0 0 144 144" aria-hidden="true">
        <circle cx="72" cy="72" r="56" className="ring" />
        <circle cx="72" cy="72" r="37" className="ring faint dashed" />
        <circle cx="72" cy="72" r="18" className="ring faint" />
        {/* crosshair with a gap round the ship */}
        <path d="M72 16 V60 M72 84 V128 M16 72 H60 M84 72 H128" className="axis" />
        {/* compass ticks every 30 degrees */}
        <g className="rticks">
          {RADAR_TICKS.map((i) => (
            <line key={i} x1="72" y1="10.5" x2="72" y2="15" transform={`rotate(${i * 30} 72 72)`} />
          ))}
        </g>
        {/* forward marker */}
        <polygon points="72,3.5 76,9 68,9" className="fwd" />
        <polygon points="72,62 78,78 72,74 66,78" className="self" />
      </svg>
      </div>
      <span className="radar-gem" aria-hidden="true" />

    </aside>
  );
}

// BOTTOM-LEFT: the ship card. A diamond portrait of your ship, its name, the hull bar,
// a shorter shield bar beneath it, and the wave chip with a line showing wave progress.
function ShipCard() {
  const hull = useGameStore((s) => s.hud.hull);
  const maxHull = useGameStore((s) => s.hud.maxHull);
  const shield = useGameStore((s) => s.hud.shield);
  const maxShield = useGameStore((s) => s.hud.maxShield);
  const guns = useGameStore((s) => s.hud.guns);
  const portrait = useGameStore((s) => s.shipPortrait);
  const low = hull < maxHull * 0.3;
  return (
    <section ref={(el) => (hudEls.vitals = el)} className={`hud-block hud-card ${low ? 'low' : ''}`} aria-label={`Hull ${Math.ceil(hull)} of ${maxHull}, shield ${Math.ceil(shield)} of ${maxShield}`}>
      <div className="sc-portrait" aria-hidden="true">
        <i className="sc-fin l" /><i className="sc-fin r" />
        <div className="sc-diamond">
          <div className="sc-pic">{portrait && <img src={portrait} alt="" draggable={false} />}</div>
        </div>
        <i className="sc-gem" />
      </div>
      <div className="sc-body">
        <div className="sc-name">{SHIPS[PLAYER_SHIP_ID].name}</div>
        <CardBar kind="hull" value={hull} max={maxHull} warn={low} rowRef={(el) => (hudEls.hullRow = el)} />
        <CardBar kind="shield" value={shield} max={maxShield} offline={shield <= 0.5} rowRef={(el) => (hudEls.shieldRow = el)} />
        <div ref={(el) => (hudEls.weapon = el)} className="sc-weapon">
          <span className="sc-chip">
            <span className="gun-ticks" aria-label={`${guns} cannons`}>
              {[0, 1, 2].map((i) => <i key={i} className={i < guns ? 'on' : ''} />)}
            </span>
            PULSE LASER
          </span>
          <span className="sc-ammo" aria-label="Infinite ammo">∞</span>
        </div>
      </div>
    </section>
  );
}


// BOTTOM-RIGHT: Nova ability ring, active buffs, weapon strip
function Loadout() {
  const novaReady = useGameStore((s) => s.hud.novaReady);
  const novaSeconds = useGameStore((s) => s.hud.novaSeconds);
  const rapid = useGameStore((s) => s.hud.rapid);
  const multi = useGameStore((s) => s.hud.multi);
  const locked = useGameStore((s) => s.hud.locked);
  const ready = novaReady >= 1;
  const fire = () => { if (ready) input.novaQueued = true; };
  // count ready transitions so a burst animation replays each time Nova comes online
  const readyCount = useRef(0);
  const wasReady = useRef(ready);
  if (ready && !wasReady.current) readyCount.current++;
  wasReady.current = ready;
  return (
    <div className="hud-block hud-loadout">
      <div className="loadout-row">
        <div className="buffs">
          {locked && <span className="buff lock">TARGET LOCK</span>}
          {rapid > 0 && <span className="buff rapid">RAPID {Math.ceil(rapid)}s</span>}
          {multi > 0 && <span className="buff multi">MULTI {Math.ceil(multi)}s</span>}
        </div>
        <button type="button" className={`nova-btn ui-interactive ${ready ? 'ready' : ''}`} aria-label="Nova ability, key Q" onClick={fire}>
          {ready && readyCount.current > 0 && <span key={readyCount.current} className="nova-burst" />}
          <svg viewBox="0 0 80 80" aria-hidden="true">
            <defs><clipPath id="nova-core"><circle cx="40" cy="40" r="34" /></clipPath></defs>
            <circle cx="40" cy="40" r="37" className="nv-track" />
            <circle cx="40" cy="40" r="37" className="nv-prog" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - 100 * novaReady} transform="rotate(-90 40 40)" />
            <image href={NOVA_ICON.src} x="4" y="4" width="72" height="72" clipPath="url(#nova-core)" className={`nv-art ${ready ? '' : 'dim'}`} />
          </svg>
          {!ready && <span className="nv-cd">{Math.ceil(novaSeconds)}</span>}
          <kbd className="nv-key">Q</kbd>
        </button>
      </div>
    </div>
  );
}

const Reticle = () => (
  <svg className="reticle-svg" width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden="true">
    <path d="M 20 24 A 18 18 0 0 1 28 18" /><path d="M 44 18 A 18 18 0 0 1 52 24" />
    <path d="M 52 48 A 18 18 0 0 1 44 54" /><path d="M 28 54 A 18 18 0 0 1 20 48" />
    <line x1="36" y1="8" x2="36" y2="17" /><line x1="36" y1="55" x2="36" y2="64" />
    <line x1="8" y1="36" x2="17" y2="36" /><line x1="55" y1="36" x2="64" y2="36" />
    <circle cx="36" cy="36" r="2" className="dot" />
  </svg>
);

function Banner() {
  const banner = useGameStore((s) => s.banner);
  if (!banner) return null;
  return (
    <div key={banner.id} className={`banner ${banner.kind}`}>
      <div className="banner-line" />
      <div className="banner-title">{banner.title}</div>
      {banner.subtitle && <div className="banner-sub">{banner.subtitle}</div>}
      <div className="banner-line" />
    </div>
  );
}

// Last-resort hint from the onboarding coach: only appears when a player seems stuck,
// and never for something they have already done.
function CoachHint() {
  const hint = useGameStore((s) => s.hud.hint);
  const [text, setText] = useState(null);
  useEffect(() => { if (hint) setText(hint); }, [hint]);
  if (!text) return null;
  const [key, action] = text.split(' · ');
  return (
    <div className={`coach-hint ${hint ? 'on' : ''}`} key={text}>
      <kbd>{key}</kbd><span>{action}</span>
    </div>
  );
}

export default function GameHUD() {
  const phase = useGameStore((s) => s.phase);
  const hideCursor = phase === 'playing';
  return (
    <div className={`hud ${hideCursor ? 'no-cursor' : ''} ${phase === 'dying' ? 'dying' : ''}`}>
      <div className="fx-lowshield" ref={(el) => (hudEls.lowShield = el)} />
      <div className="fx-lowhull" ref={(el) => (hudEls.lowHull = el)} />
      <div className="fx-damage" ref={(el) => (hudEls.damage = el)} />
      <div className="fx-shield" ref={(el) => (hudEls.shield = el)} />
      <div className="fx-nova" ref={(el) => (hudEls.nova = el)} />
      <div className="floaters">
        {Array.from({ length: 20 }, (_, i) => <div key={i} className="floater" ref={(el) => (hudEls.floaters[i] = el)} />)}
      </div>
      <div className="offscreen">
        {Array.from({ length: 12 }, (_, i) => <div key={i} className="offscreen-arrow" ref={(el) => (hudEls.offscreen[i] = el)} />)}
      </div>
      <div className="target-bracket lock" ref={(el) => (hudEls.lock = el)}><span className="bracket-label" /></div>
      <div className="target-bracket assist" ref={(el) => (hudEls.assist = el)}><span className="bracket-label" /></div>
      {phase === 'playing' && (
        <div className="reticle" ref={(el) => (hudEls.reticle = el)}>
          <Reticle />
          <div className="hitmarker" ref={(el) => (hudEls.hitmarker = el)}><i /><i /><i /><i /></div>
        </div>
      )}
      <MissionStatus />
      <ComboMeter />
      <BossGauge />
      <Radar />
      <ShipCard />
      <Nitro />
      <Loadout />
      <Banner />
      <CoachHint />
    </div>
  );
}
