import { useEffect } from 'react';
import { useGameStore } from './store/gameStore';
import { useGameControls } from './hooks/useGameControls';
import { audio } from './systems/AudioSystem';
import { setPaint } from './components/game/shipPaint';
import GameCanvas from './components/game/GameCanvas';
import MainMenu from './components/ui/MainMenu';
import Hangar from './components/ui/Hangar';
import Records from './components/ui/Records';
import Settings from './components/ui/Settings';
import GameHUD from './components/ui/GameHUD';
import PauseMenu from './components/ui/PauseMenu';
import UpgradeSelection from './components/ui/UpgradeSelection';
import GameOver from './components/ui/GameOver';
import LoadingScreen from './components/ui/LoadingScreen';

function useAudioDirector() {
  const screen = useGameStore((s) => s.screen);
  const phase = useGameStore((s) => s.phase);
  const settings = useGameStore((s) => s.settings);

  // Browsers only allow audio after a user gesture. The first click OR key press unlocks
  // it, once: both listeners are removed together, and the *current* settings are read at
  // that moment. (Previously a leftover key listener re-applied the volumes from page
  // load on the first key press, e.g. Space for boost, which silenced the audio.)
  useEffect(() => {
    const unlock = () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      audio.init();
      const s = useGameStore.getState();
      audio.setVolumes({ master: s.settings.masterVolume, music: s.settings.musicVolume, sfx: s.settings.sfxVolume });
      audio.playMusic(s.screen === 'game' && s.phase !== 'gameover' ? 'game' : 'menu');
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (!audio.ready) return;
    audio.setVolumes({ master: settings.masterVolume, music: settings.musicVolume, sfx: settings.sfxVolume });
  }, [settings.masterVolume, settings.musicVolume, settings.sfxVolume]);

  useEffect(() => {
    if (!audio.ready) return;
    audio.playMusic(screen === 'game' && phase !== 'gameover' ? 'game' : 'menu');
  }, [screen, phase]);
}

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const shipPaint = useGameStore((s) => s.settings.shipPaint);
  useEffect(() => setPaint(shipPaint), [shipPaint]);
  const phase = useGameStore((s) => s.phase);
  const intro = useGameStore((s) => s.intro);
  const goto = useGameStore((s) => s.goto);
  useGameControls(screen === 'game');
  useAudioDirector();

  return (
    <div className="app">
      <GameCanvas />
      {screen === 'menu' && <MainMenu />}
      {screen === 'hangar' && <Hangar />}
      {screen === 'records' && <Records />}
      {screen === 'settings' && <Settings onBack={() => goto('menu')} />}
      {screen === 'game' && (
        <>
          {phase !== 'gameover' && !intro && <GameHUD />}
          {phase === 'paused' && <PauseMenu />}
          {phase === 'upgrade' && <UpgradeSelection />}
          {phase === 'gameover' && <GameOver />}
        </>
      )}
      <LoadingScreen />
    </div>
  );
}
