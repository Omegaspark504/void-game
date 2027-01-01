// Post-processing chain (medium/high quality):
//   SSAO (N8AO) → motion blur → volumetric sun shafts → bloom → filmic tone map + grade
//   → chromatic aberration → film grain → vignette → SMAA
// Low quality renders straight to screen with the renderer's ACES tone mapping instead.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, ChromaticAberration, Noise, SMAA, GodRays, N8AO } from '@react-three/postprocessing';
import { BlendFunction, KernelSize, ShockWaveEffect } from 'postprocessing';
import { QUALITY } from '../../../config/gameConfig';
import { useGameStore } from '../../../store/gameStore';
import { world } from '../../../systems/world';
import { screenFx } from '../../../systems/effects';
import { sunMesh } from '../SpaceEnvironment';
import { ColorGradeEffect } from './ColorGradeEffect';
import { MotionBlurEffect } from './MotionBlurEffect';

const Off = () => <></>;

export default function PostFX({ quality }) {
  const q = QUALITY[quality] || QUALITY.high;
  const camera = useThree((s) => s.camera);
  const motionBlurOn = useGameStore((s) => s.settings.motionBlur) && q.blurSamples > 0;
  const ca = useRef();

  const grade = useMemo(() => new ColorGradeEffect(), []);
  const blur = useMemo(
    () => (motionBlurOn ? new MotionBlurEffect(camera, { samples: q.blurSamples, strength: 0.55 }) : null),
    [camera, motionBlurOn, q.blurSamples],
  );
  // Nova: a real refraction ripple that bends the view as the blast front passes
  const shock = useMemo(() => new ShockWaveEffect(camera, new THREE.Vector3(), { speed: 2.3, maxRadius: 1.5, waveSize: 0.22, amplitude: 0.05 }), [camera]);
  const lastNova = useRef(0);
  useEffect(() => () => shock.dispose(), [shock]);
  useEffect(() => () => grade.dispose(), [grade]);
  useEffect(() => () => blur?.dispose(), [blur]);

  useFrame((_, dt) => {
    const p = world.player;
    if (p) shock.position.copy(p.pos);
    const nf = world.novaFx;
    if (nf && nf.seq !== lastNova.current) { lastNova.current = nf.seq; shock.explode(); }
    const inGame = useGameStore.getState().screen === 'game';
    // gameplay-driven grade: colour drains as hull gets critical, warms slightly when boosting
    const hullK = inGame && p?.alive ? p.hull / Math.max(1, world.stats?.maxHull || 100) : 1;
    const danger = Math.max(0, (0.3 - hullK) / 0.3) * 0.8 + screenFx.damage * 0.25;
    const k = 1 - Math.exp(-dt * 4);
    grade.uniforms.get('uDanger').value += (Math.min(1, danger) - grade.uniforms.get('uDanger').value) * k;
    grade.uniforms.get('uBoost').value += ((inGame && p?.boosting ? 1 : 0) - grade.uniforms.get('uBoost').value) * k;
    if (ca.current) {
      const boost = inGame && p?.boosting ? 0.0012 : 0;
      const o = 0.0004 + boost + screenFx.damage * 0.004 + screenFx.nova * 0.004;
      ca.current.offset.set(o, o * 0.6);
    }
  });

  if (!q.bloom) return null;
  return (
    // No MSAA: multisampled float buffers at retina resolution overload the GPU (that caused the
    // black compositor flicker). SMAA gives clean edges for a fraction of the cost.
    <EffectComposer multisampling={0} frameBufferType={THREE.HalfFloatType}>
      {q.ao ? (
        <N8AO halfRes depthAwareUpsampling quality="performance" aoRadius={2.2} distanceFalloff={0.6} intensity={2.4} color="#03050a" />
      ) : <Off />}
      {blur ? <primitive object={blur} dispose={null} /> : <Off />}
      {q.godRays > 0 ? (
        <GodRays sun={sunMesh} samples={q.godRays} density={0.94} decay={0.92} weight={0.32} exposure={0.42}
          clampMax={1} blur kernelSize={KernelSize.SMALL} resolutionScale={0.5} blendFunction={BlendFunction.SCREEN} />
      ) : <Off />}
      <Bloom mipmapBlur intensity={0.95} luminanceThreshold={0.95} luminanceSmoothing={0.25} radius={0.75} levels={quality === 'high' ? 8 : 6} />
      <primitive object={shock} dispose={null} />
      <primitive object={grade} dispose={null} />
      <ChromaticAberration ref={ca} blendFunction={BlendFunction.NORMAL} offset={new THREE.Vector2(0.0004, 0.0003)} radialModulation={false} modulationOffset={0} />
      <Noise premultiply opacity={0.28} />
      <Vignette eskil={false} offset={0.22} darkness={0.7} />
      {q.smaa ? <SMAA /> : <Off />}
    </EffectComposer>
  );
}
