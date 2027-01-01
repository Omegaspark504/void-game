import { Suspense, useEffect, useRef, useState } from 'react';
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/gameStore';
import { QUALITY, PLAYER_SHIP_ID } from '../../config/gameConfig';
import { resetWorld, rebase } from '../../systems/world';
import { beginLaunch, cancelLaunch, menuPose } from '../../systems/launch';
import { audio } from '../../systems/AudioSystem';
import { camFx } from '../../systems/effects';
import { resetEffects } from '../../systems/effects';
import { beginRun } from '../../systems/simulation';
import { startWave } from '../../systems/WaveSystem';
import { world } from '../../systems/world';
import SpaceEnvironment from './SpaceEnvironment';
import PlayerShip from './PlayerShip';
import CameraController from './CameraController';
import AsteroidManager from './AsteroidManager';
import AlienManager from './AlienManager';
import ProjectileManager from './ProjectileManager';
import PowerUpManager from './PowerUpManager';
import Creatures from './Creatures';
import ExplosionEffects from './ExplosionEffects';
import GameLoop from './GameLoop';
import MenuScene from './MenuScene';
import HudBridge from './HudBridge';
import PostFX from './postfx/PostFX';

// PCF with Vogel-disk filtering: soft edges controlled per light via shadow.radius.
const SHADOWS = { type: THREE.PCFShadowMap };

// Compile every material in the scene up front, including the hidden enemy and elite
// pools, so the first fighter, boss or hit never stalls the frame on a shader compile.
function Precompile({ runId }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try { gl.compile(scene, camera); } catch { /* compile is an optimisation only */ }
    });
    return () => cancelAnimationFrame(id);
  }, [gl, scene, camera, runId]);
  return null;
}

function GameWorld({ runId, shipId }) {
  const started = useRef(0);
  // Initialise the simulation synchronously on the first render of a new run so
  // every child sees a valid world on its first frame.
  if (started.current !== runId) {
    started.current = runId;
    const { continueRun, savedRun } = useGameStore.getState();
    const saved = continueRun ? savedRun : null;
    resetEffects();
    resetWorld(shipId, saved);
    // From the main menu: pick up exactly where the menu ship is. Moving the new world to
    // the menu's travel point keeps the stars and dust continuous through the cut.
    if (useGameStore.getState().intro && beginLaunch()) {
      rebase(menuPose.focusZ);
      audio.play('boost');
      camFx.fovPunch += 3;
    } else {
      cancelLaunch();
      if (useGameStore.getState().intro) useGameStore.getState().endIntro();
    }
  }
  useEffect(() => {
    beginRun(useGameStore.getState().continueRun ? useGameStore.getState().savedRun : null);
  }, [runId]);

  return (
    <>
      <GameLoop />
      <CameraController />
      <PlayerShip shipId={world.shipId} />
      <AsteroidManager />
      <AlienManager />
      <ProjectileManager />
      <PowerUpManager />
      <Creatures />
      <HudBridge />
      <Precompile runId={runId} />
    </>
  );
}

export default function GameCanvas() {
  const screen = useGameStore((s) => s.screen);
  const runId = useGameStore((s) => s.runId);
  const shipId = PLAYER_SHIP_ID;
  const quality = useGameStore((s) => s.settings.quality);
  const q = QUALITY[quality] || QUALITY.high;
  const inGame = screen === 'game';
  // Adaptive resolution: scale down when frames are slow, back up when there is headroom.
  const [dprScale, setDprScale] = useState(1);
  useEffect(() => setDprScale(1), [quality]);
  const maxDpr = Math.min(q.dpr, window.devicePixelRatio || 1);
  const dpr = Math.max(0.75, maxDpr * dprScale);

  return (
    <Canvas
      className="game-canvas"
      dpr={dpr}
      shadows={SHADOWS}
      gl={{ antialias: !q.bloom, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 60, near: 0.3, far: 6000, position: [0, 3, 14] }}
      onCreated={(state) => {
        const { gl } = state;
        if (import.meta.env.DEV) window.__void = { state, world, THREE, store: useGameStore, startWave };
        // Used only on Low quality (no composer); the post chain does its own filmic tone mapping.
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.setClearColor('#010208');
      }}
    >
      <PerformanceMonitor
        bounds={() => [50, 58]}
        flipflops={6}
        onDecline={() => setDprScale((v) => Math.max(0.6, +(v - 0.15).toFixed(2)))}
        onIncline={() => setDprScale((v) => Math.min(1, +(v + 0.1).toFixed(2)))}
      />
      <Suspense fallback={null}>
        <SpaceEnvironment quality={quality} />
        {inGame ? <GameWorld runId={runId} shipId={shipId} /> : <MenuScene shipId={shipId} mode={screen === 'hangar' ? 'hangar' : 'menu'} />}
        <ExplosionEffects quality={quality} />
      </Suspense>
      <PostFX quality={quality} />
    </Canvas>
  );
}
