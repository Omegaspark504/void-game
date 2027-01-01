import { Play, RotateCcw, Settings as SettingsIcon, Gamepad2, House } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import Settings, { ControlsPanel } from './Settings';
import { uiSound } from './uiSound';

export default function PauseMenu() {
  const { pauseView, setPauseView, togglePause, startGame, quitToMenu } = useGameStore();
  if (pauseView === 'settings') {
    return <Settings onBack={() => setPauseView('main')} />;
  }
  if (pauseView === 'controls') {
    return <ControlsPanel onBack={() => setPauseView('main')} />;
  }
  const items = [
    { label: 'RESUME', icon: Play, action: togglePause },
    { label: 'RESTART', icon: RotateCcw, action: () => startGame(false) },
    { label: 'SETTINGS', icon: SettingsIcon, action: () => setPauseView('settings') },
    { label: 'CONTROLS', icon: Gamepad2, action: () => setPauseView('controls') },
    { label: 'MAIN MENU', icon: House, action: quitToMenu },
  ];
  return (
    <div className="screen pause-screen ui-interactive">
      <div className="pause-band" />
      <div className="pause-left">
        <h2 className="pause-title">PAUSED</h2>
        <nav className="menu-list pause-list">
          {items.map((it, i) => (
            <button
              key={it.label}
              className={`menu-item${it.label === 'MAIN MENU' ? ' pause-exit' : ''}`}
              style={{ animationDelay: `${0.12 + i * 0.05}s` }}
              onClick={it.action}
              {...uiSound}
            >
              <it.icon size={17} strokeWidth={1.6} /><span className="menu-label">{it.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
