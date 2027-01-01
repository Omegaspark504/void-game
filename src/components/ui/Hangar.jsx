import { Check, Pipette } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { SHIPS, PLAYER_SHIP_ID } from '../../config/gameConfig';
import { uiSound } from './uiSound';
import { PAINTS } from '../game/shipPaint';
import Blade, { SegBar } from './Blade';

// Three plain ratings instead of a spec sheet: what the ship is good at, at a glance.
const RATINGS = [
  ['ARMOR', (s) => (s.maxHull + s.maxShield) / 300],
  ['FIREPOWER', (s) => (s.damage * s.fireRate) / 150],
  ['SPEED', (s) => (s.speed + s.boost) / 2.4],
];

export default function Hangar() {
  const { goto } = useGameStore();
  const paint = useGameStore((s) => s.settings.shipPaint);
  const update = useGameStore((s) => s.updateSettings);
  const isPreset = PAINTS.some((p) => p.hex === paint);
  const ship = SHIPS[PLAYER_SHIP_ID];
  return (
    <Blade side="right" title="HANGAR" tag={ship.name} onBack={() => goto('menu')} width={460} className="hangar-blade">
      <div className="h-ratings">
        {RATINGS.map(([label, get], r) => (
          <div key={label} className="h-rating">
            <span>{label}</span>
            <SegBar ratio={get(ship.stats)} cells={5} delay={0.3 + r * 0.1} />
          </div>
        ))}
      </div>
      <div className="section-label">PAINT</div>
      <div className="paint-row">
        {PAINTS.map((p) => {
          const active = p.hex === paint;
          return (
            <button key={p.id} title={p.name} className={`paint-swatch ${active ? 'active' : ''}`}
              style={{ '--swatch': p.swatch || p.hex }} onClick={() => update({ shipPaint: p.hex })} {...uiSound}>
              {active && <Check size={14} strokeWidth={2.5} />}
            </button>
          );
        })}
        <label title="Custom colour" className={`paint-swatch custom ${!isPreset ? 'active' : ''}`} style={{ '--swatch': !isPreset ? paint : 'transparent' }}>
          <Pipette size={14} />
          <input type="color" value={paint || '#d9822b'} onChange={(e) => update({ shipPaint: e.target.value })} />
        </label>
      </div>
      <div className="paint-name">{(PAINTS.find((p) => p.hex === paint)?.name) || `CUSTOM ${paint?.toUpperCase()}`}</div>
    </Blade>
  );
}
