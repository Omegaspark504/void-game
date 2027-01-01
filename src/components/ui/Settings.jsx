import { useState } from 'react';
import { ChevronRight, Volume2, Music, AudioLines, Monitor, Mouse, Keyboard, Wind, Gamepad2 } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { uiSound } from './uiSound';
import Blade from './Blade';

function Slider({ icon: Icon, label, value, min = 0, max = 1, step = 0.01, format, onChange }) {
  return (
    <label className="setting-row">
      <span className="setting-label"><Icon size={15} strokeWidth={1.6} />{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` }} />
      <span className="setting-value">{format ? format(value) : `${Math.round(value * 100)}%`}</span>
    </label>
  );
}

export const CONTROL_GROUPS = [
  ['FLIGHT', [['W / ↑', 'Accelerate'], ['S / ↓', 'Slow down'], ['A D / ← →', 'Strafe'], ['MOUSE', 'Aim & steer'], ['SPACE', 'Boost']]],
  ['COMBAT', [['LEFT CLICK', 'Fire (hold)'], ['RIGHT CLICK', 'Lock / unlock target'], ['Q', 'Nova Blast']]],
  ['SYSTEM', [['ESC', 'Pause / back'], ['1 2 3', 'Pick an upgrade']]],
];

// Dedicated controls screen, opened from Settings and from the pause menu.
export function ControlsPanel({ onBack }) {
  return (
    <Blade title="CONTROLS" onBack={onBack} width={500}>
      {CONTROL_GROUPS.map(([group, rows]) => (
        <section key={group}>
          <div className="section-label">{group}</div>
          {rows.map(([k, d]) => (
            <div key={k} className="control-item"><span>{d}</span><kbd>{k}</kbd></div>
          ))}
        </section>
      ))}
    </Blade>
  );
}

export default function Settings({ onBack }) {
  const settings = useGameStore((s) => s.settings);
  const update = useGameStore((s) => s.updateSettings);
  const [view, setView] = useState('main');
  if (view === 'controls') return <ControlsPanel onBack={() => setView('main')} />;
  return (
    <Blade title="SETTINGS" onBack={onBack} width={600}>
      <section>
        <div className="section-label">AUDIO</div>
        <Slider icon={Volume2} label="Master volume" value={settings.masterVolume} onChange={(v) => update({ masterVolume: v })} />
        <Slider icon={Music} label="Music volume" value={settings.musicVolume} onChange={(v) => update({ musicVolume: v })} />
        <Slider icon={AudioLines} label="Sound effects" value={settings.sfxVolume} onChange={(v) => update({ sfxVolume: v })} />
      </section>
      <section>
        <div className="section-label">GRAPHICS & INPUT</div>
        <div className="setting-row">
          <span className="setting-label"><Monitor size={15} strokeWidth={1.6} />Graphics quality</span>
          <div className="segmented">
            {['low', 'medium', 'high'].map((q) => (
              <button key={q} className={settings.quality === q ? 'active' : ''} onClick={() => update({ quality: q })} {...uiSound}>{q.toUpperCase()}</button>
            ))}
          </div>
        </div>
        <label className="setting-row">
          <span className="setting-label"><Wind size={15} strokeWidth={1.6} />Motion blur</span>
          <input type="checkbox" className="toggle" checked={settings.motionBlur} disabled={settings.quality === 'low'} onChange={(e) => update({ motionBlur: e.target.checked })} />
          <span className="setting-value">{settings.quality === 'low' ? 'N/A' : settings.motionBlur ? 'ON' : 'OFF'}</span>
        </label>
        <Slider icon={Mouse} label="Mouse sensitivity" value={settings.sensitivity} min={0.3} max={2} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => update({ sensitivity: v })} />
        <label className="setting-row">
          <span className="setting-label"><Keyboard size={15} strokeWidth={1.6} />Gameplay hints</span>
          <input type="checkbox" className="toggle" checked={settings.showControls} onChange={(e) => update({ showControls: e.target.checked })} />
          <span className="setting-value">{settings.showControls ? 'ON' : 'OFF'}</span>
        </label>
      </section>
      <section>
        <div className="section-label">INPUT</div>
        <button className="setting-link" onClick={() => setView('controls')} {...uiSound}>
          <span className="setting-label"><Gamepad2 size={15} strokeWidth={1.6} />Game controls</span>
          <ChevronRight size={18} />
        </button>
      </section>
    </Blade>
  );
}
