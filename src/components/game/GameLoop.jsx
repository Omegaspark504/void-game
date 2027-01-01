import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/gameStore';
import { updateSimulation } from '../../systems/simulation';
import { world } from '../../systems/world';
import { envFocus } from './SpaceEnvironment';
import { useEffect } from 'react';
import { launch, LAUNCH_TIME, launchBoost } from '../../systems/launch';
import { audio } from '../../systems/AudioSystem';
import { PLAYER } from '../../config/gameConfig';

// Engine sound: playback rate by speed. Normal at cruise, lower when you slow down,
// rising through max thrust and up again on boost.
function engineRate(v) {
  const { minSpeed: lo, cruiseSpeed: mid, maxSpeed: hi, boostSpeed: top } = PLAYER;
  if (v <= mid) return 0.86 + 0.14 * Math.max(0, (v - lo) / (mid - lo));
  if (v <= hi) return 1 + 0.18 * (v - mid) / (hi - mid);
  return 1.18 + 0.34 * Math.min(1, (v - hi) / (top - hi));
}

// Drives the simulation before anything renders (negative priority runs first).
export default function GameLoop() {
  useEffect(() => () => { audio.engineOff(250); audio.stopAll('alienHum'); audio.omenStop(300); }, []);
  useFrame(({ camera }, delta) => {
    const { phase, settings } = useGameStore.getState();
    if (!world.player) return;
    if (phase === 'playing' || phase === 'dying') {
      updateSimulation(Math.min(delta, 1 / 20), camera, settings);
      if (launch.active) {
        launch.t += Math.min(delta, 1 / 20);
        if (launch.t >= LAUNCH_TIME) {
          launch.active = false;
          useGameStore.getState().endIntro();
        }
      }
    }
    const p = world.player;
    if (phase === 'playing' && p.alive) {
      const v = Math.max(p.speed, launchBoost() * PLAYER.boostSpeed);
      const boost = p.boosting || launchBoost() > 0.5;
      audio.setEngine(engineRate(v), 0.75 + 0.3 * Math.min(1, v / PLAYER.maxSpeed) + (boost ? 0.3 : 0));
    } else {
      audio.engineOff(phase === 'dying' ? 900 : 300);
    }
    // enemy engine hums freeze with the game (pause, upgrade screen, game over)
    audio.pauseAll('alienHum', !(phase === 'playing' || phase === 'dying'));
    audio.omenPause(!(phase === 'playing' || phase === 'dying'));
    envFocus.pos.copy(world.player.pos);
    envFocus.speed = world.player.speed;
    envFocus.boosting = world.player.boosting;
    envFocus.dir = -1;
  }, -1);
  return null;
}
