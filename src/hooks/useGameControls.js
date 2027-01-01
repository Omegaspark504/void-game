import { useEffect } from 'react';
import { input, resetInput } from '../systems/input';
import { useGameStore } from '../store/gameStore';

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyQ']);

// Wires keyboard and mouse into the shared input object while a run is on screen.
export function useGameControls(active) {
  useEffect(() => {
    if (!active) return undefined;
    const store = useGameStore;

    const setMouse = (e) => {
      input.mouse.px = e.clientX;
      input.mouse.py = e.clientY;
      input.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      input.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    const playing = () => store.getState().phase === 'playing';

    const onKeyDown = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        const { phase, pauseView } = store.getState();
        if (phase === 'paused' && pauseView !== 'main') store.getState().setPauseView('main');
        else store.getState().togglePause();
        return;
      }
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!playing()) return;
      if (e.code === 'KeyQ' && !e.repeat) input.novaQueued = true;
      if (e.code === 'Space' && !e.repeat) input.boostQueued = true;
      input.keys.add(e.code);
    };
    const onKeyUp = (e) => input.keys.delete(e.code);
    const onDown = (e) => {
      setMouse(e);
      if (!playing() || e.target.closest?.('.ui-interactive')) return;
      if (e.button === 0) input.fire = true;
      if (e.button === 2) input.lockQueued = true;
    };
    const onUp = (e) => {
      if (e.button === 0) input.fire = false;
    };
    const onContext = (e) => e.preventDefault();
    const pauseIfPlaying = () => {
      resetInput();
      if (playing()) store.getState().togglePause();
    };
    const onVisibility = () => {
      if (document.hidden) pauseIfPlaying();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', setMouse);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('contextmenu', onContext);
    window.addEventListener('blur', pauseIfPlaying);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', setMouse);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('contextmenu', onContext);
      window.removeEventListener('blur', pauseIfPlaying);
      document.removeEventListener('visibilitychange', onVisibility);
      resetInput();
    };
  }, [active]);
}
