import { Play, RotateCcw, Warehouse, Trophy, Settings as SettingsIcon } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { VERSION } from '../../config/gameConfig';
import { uiSound } from './uiSound';

export default function MainMenu() {
  const { startGame, goto, savedRun } = useGameStore();
  const items = [
    { label: 'NEW GAME', icon: Play, action: () => startGame(false) },
    // only when there's a run to go back to (left from the pause menu this session)
    ...(savedRun ? [{ label: 'CONTINUE', icon: RotateCcw, action: () => startGame(true) }] : []),
    { label: 'HANGAR', icon: Warehouse, action: () => goto('hangar') },
    { label: 'RECORDS', icon: Trophy, action: () => goto('records') },
    { label: 'SETTINGS', icon: SettingsIcon, action: () => goto('settings') },
  ];
  return (
    <div className="screen menu-screen ui-interactive">
      <div className="menu-left">
        <div className="title-block">
          <h1 className="title-void">VOID</h1>
          <div className="title-sub">SPACE INTERCEPTOR</div>
        </div>
        <nav className="menu-list">
          {items.map((it, i) => (
            <button key={it.label} className="menu-item" style={{ animationDelay: `${0.25 + i * 0.08}s` }} disabled={it.disabled} onClick={it.action} {...uiSound}>
              <it.icon size={18} strokeWidth={1.6} />
              <span className="menu-label">{it.label}</span>
            </button>
          ))}
        </nav>
      </div>
      <div className="menu-footer">
        <span>{VERSION}</span>
      </div>
    </div>
  );
}
