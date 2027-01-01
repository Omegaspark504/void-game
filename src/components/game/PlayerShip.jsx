import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { NOVA, PLAYER, SHIPS } from '../../config/gameConfig';
import { world } from '../../systems/world';
import { useShipModel, setFlash } from './models';
import { playerShipTweak } from './shipMaterials';
import EngineGlow from './EngineGlow';
import ShieldField from './ShieldField';
import EngineTrail from './EngineTrail';
import { getGlowTexture } from './proceduralAssets';
import { applyLaunchPose, launch, launchBoost } from '../../systems/launch';
import { useGameStore } from '../../store/gameStore';
import { renderShipPortrait } from './shipPortrait';

const RED = new THREE.Color('#ff3a2a');
const poseEuler = new THREE.Euler();
const poseQuat = new THREE.Quaternion();
const posePos = new THREE.Vector3();

// The ship's rotation for this frame; shared by the model and the engine streaks so the
// streaks start exactly at the nozzles.
function shipRotation(p, t) {
  const aim = world.aimRel;
  const yaw = Math.atan2(-(aim.x - p.pos.x), -aim.z) * 0.18;
  return poseEuler.set(p.pitch + Math.sin(t * 1.3) * 0.015, yaw, p.bank, 'YXZ');
}

function MuzzleFlash({ index, position }) {
  const ref = useRef();
  const mat = useMemo(() => new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#a8f4ff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }), []);
  useFrame(() => {
    const v = world.muzzle[index] || 0;
    ref.current.visible = v > 0.02;
    ref.current.scale.setScalar(0.6 + v * 2.4);
    mat.opacity = v;
  });
  return <sprite ref={ref} position={position} material={mat} />;
}

export default function PlayerShip({ shipId }) {
  const def = SHIPS[shipId] || SHIPS.interceptor;
  const model = useShipModel(def, { cloneMaterials: true, tweak: playerShipTweak });
  const group = useRef();
  // portrait for the HUD card, rendered once the model (and its paint) is ready
  useEffect(() => {
    const id = setTimeout(() => {
      const url = renderShipPortrait(model);
      if (url) useGameStore.setState({ shipPortrait: url });
    }, 60);
    return () => clearTimeout(id);
  }, [model]);

  // Engines show the fuel tank: dimmer as boost fuel runs low, sputtering when empty.
  const power = () => {
    const p = world.player;
    if (!p) return 1;
    if (p.boosting || launchBoost() > 0.5) return 2;
    const base = 0.6 + Math.min(1, p.speed / 72) * 0.6;
    const fuel = Math.min(1, p.boost / 100);
    const sputter = p.boost < PLAYER.boostMinToStart && Math.random() < 0.18 ? 0.35 : 1;
    return base * (0.55 + 0.45 * fuel) * sputter;
  };
  // Nova core on the spine: fills as the ability recharges, breathes gold when ready.
  const novaRef = useRef();
  const body = useRef();
  const fill = useRef();
  const engineLight = useRef();
  const novaMat = useMemo(() => new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#ffc23a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }), []);

  useFrame((state, dt) => {
    const p = world.player;
    if (!p || !group.current) return;
    body.current.visible = p.alive;
    fill.current.intensity = p.alive ? 14 : 0;
    engineLight.current.intensity = p.alive ? 1.5 + power() * 3 : 0;
    poseQuat.setFromEuler(shipRotation(p, state.clock.elapsedTime));
    posePos.copy(p.pos);
    const sc = applyLaunchPose(posePos, poseQuat);
    group.current.position.copy(posePos);
    group.current.quaternion.copy(poseQuat);
    group.current.scale.setScalar(sc);
    setFlash(model, p.hitFlash * 0.8, RED);
    const t = state.clock.elapsedTime;
    const charge = 1 - p.novaCd / NOVA.cooldown;
    const ready = p.novaCd <= 0;
    const breath = ready ? 0.75 + 0.25 * Math.sin(t * 4) : 1;
    novaRef.current.scale.setScalar((0.35 + charge * 0.9 + (ready ? 0.5 : 0)) * breath);
    novaMat.opacity = ready ? 0.85 * breath : 0.08 + charge * 0.3;
  });

  // world positions of the nozzles, just behind each flame's base
  const getEngines = (out, t) => {
    const p = world.player;
    poseQuat.setFromEuler(shipRotation(p, t));
    posePos.copy(p.pos);
    const sc = launch.active ? applyLaunchPose(posePos, poseQuat) : 1;
    def.engines.forEach((e, i) => out[i].set(e[0], e[1], e[2] + 0.35).multiplyScalar(sc).applyQuaternion(poseQuat).add(posePos));
  };
  const getAlive = () => !!world.player?.alive;

  const size = model.userData.size;
  const shieldScale = useMemo(() => [size.x * 0.66, Math.max(size.y, 2) * 0.95, size.z * 0.64], [size]);
  return (
    <>
    <EngineTrail engineCount={def.engines.length} getEngines={getEngines} getPower={power} getAlive={getAlive} />
    <group ref={group}>
      {/* lights live outside the body group so hiding the ship never changes the light count */}
      <pointLight ref={fill} position={[0, 5, 7]} intensity={14} distance={16} decay={2} color="#d6e8ff" />
      <pointLight ref={engineLight} position={[def.engines[0][0], def.engines[0][1], def.engines[0][2] + 1.5]} color="#47c9ff" distance={10} decay={2} />
      <group ref={body}>
      <primitive object={model} />
      {def.engines.map((e, i) => (
        <EngineGlow key={i} position={e} color="#47c9ff" scale={0.9} getPower={power} compact />
      ))}
      {def.guns.map((g, i) => <MuzzleFlash key={i} index={i} position={g} />)}
      <MuzzleFlash index={2} position={[0, -0.5, def.guns[0][2] - 0.6]} />
      <sprite ref={novaRef} material={novaMat} position={[0, size.y * 0.42, size.z * 0.12]} />
      <ShieldField scale={shieldScale} />
      </group>
    </group>
    </>
  );
}
