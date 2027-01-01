import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { ENEMY_MODELS } from '../../config/gameConfig';
import { world } from '../../systems/world';
import { SLOT_COUNT } from '../../systems/SpawnSystem';
import { normalizeModel, setFlash } from './models';
import { alienTweak } from './shipMaterials';
import EngineGlow from './EngineGlow';
import { getGlowTexture } from './proceduralAssets';

const target = new THREE.Vector3();
const away = new THREE.Vector3();
const ringGeo = new THREE.RingGeometry(0.86, 1, 48);

// Attack telegraph: an orb swells at the nose while a ring closes in on it; the shot
// leaves the moment the ring meets the orb.
function makeTelegraph() {
  const orbMat = new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#ff6a30', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ff7a3a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false });
  return { orbMat, ringMat };
}

function EnemyPool({ type }) {
  const def = ENEMY_MODELS[type];
  const { scene } = useGLTF(def.model);
  const instances = useMemo(
    () => Array.from({ length: SLOT_COUNT }, () => normalizeModel(scene, def, { cloneMaterials: true, tweak: alienTweak })),
    [scene, def],
  );
  const groups = useRef([]);
  const half = def.length / 2;
  const sz = def.length / 9; // engine glows and telegraph grow with the hull
  const tele = useMemo(() => Array.from({ length: SLOT_COUNT }, makeTelegraph), []);
  const orbs = useRef([]);
  const rings = useRef([]);

  useFrame(({ camera, clock }) => {
    const P = world.player?.pos;
    if (!P) return;
    const slots = world.slots[type];
    for (let i = 0; i < SLOT_COUNT; i++) {
      const g = groups.current[i];
      if (!g) continue;
      const e = slots[i];
      g.visible = !!e;
      if (!e) continue;
      g.position.set(e.x, e.y, P.z + e.rz);
      // Face the player: nose is -Z, so look "away" from the player then flip via lookAt on +Z.
      target.set(P.x, P.y, P.z);
      away.copy(g.position).multiplyScalar(2).sub(target);
      g.lookAt(away);
      g.rotateZ(e.bank);
      setFlash(instances[i], e.flash > 0 ? 1 : 0);

      const orb = orbs.current[i];
      const ring = rings.current[i];
      const k = e.charge > 0 ? 1 - e.charge / e.chargeMax : e.burstLeft > 0 ? 1 : 0;
      const T = tele[i];
      orb.visible = ring.visible = k > 0;
      if (k > 0) {
        const flick = k > 0.75 ? 0.75 + 0.25 * Math.sin(clock.elapsedTime * 70) : 1;
        orb.scale.setScalar((0.8 + k * k * 4.2) * flick * sz);
        T.orbMat.opacity = (0.25 + 0.75 * k) * flick;
        const rs = e.burstLeft > 0 ? 0.01 : (1.2 + (1 - k) * 6.5) * sz;
        ring.scale.setScalar(rs);
        ring.quaternion.copy(g.quaternion).invert().multiply(camera.quaternion); // face the camera
        T.ringMat.opacity = e.burstLeft > 0 ? 0 : 0.2 + 0.8 * k;
      }
    }
  });

  return instances.map((model, i) => (
    <group key={i} ref={(el) => (groups.current[i] = el)} visible={false}>
      <primitive object={model} />
      <sprite ref={(el) => (orbs.current[i] = el)} material={tele[i].orbMat} position={[0, 0, -half * 0.95]} visible={false} />
      <mesh ref={(el) => (rings.current[i] = el)} geometry={ringGeo} material={tele[i].ringMat} position={[0, 0, -half * 0.95]} visible={false} />
      <EngineGlow position={[-0.6 * sz, 0, half * 0.92]} color="#ff3b2e" scale={0.7 * sz} getPower={() => 0.9} />
      <EngineGlow position={[0.6 * sz, 0, half * 0.92]} color="#ff3b2e" scale={0.7 * sz} getPower={() => 0.9} />
    </group>
  ));
}

function EliteShip() {
  const def = ENEMY_MODELS.elite;
  const { scene } = useGLTF(def.model);
  const model = useMemo(() => normalizeModel(scene, def, { cloneMaterials: true, tweak: alienTweak }), [scene, def]);
  const group = useRef();
  const coreMat = useMemo(() => new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#ff2a3a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }), []);
  const core = useRef();
  const light = useRef();
  const flashColor = useMemo(() => new THREE.Color('#ffd0c0'), []);
  const bossRing = useRef();
  const bossRingMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff5a3a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false }), []);

  useFrame((state) => {
    const b = world.boss;
    const P = world.player?.pos;
    const g = group.current;
    g.visible = !!b && !!P;
    if (!b || !P) { light.current.intensity = 0; return; }
    g.position.set(b.x, b.y, P.z + b.rz);
    light.current.position.set(b.x, b.y + 4, P.z + b.rz + half * 0.4);
    target.set(P.x, P.y, P.z);
    away.copy(g.position).multiplyScalar(2).sub(target);
    g.lookAt(away);
    const t = state.clock.elapsedTime;
    if (b.state === 'dying') g.rotateZ(Math.sin(b.deathT * 9) * 0.06 + b.deathT * 0.15);
    else g.rotateZ(-b.vx * 0.012);
    const pulse = b.phase2 ? 0.6 + 0.4 * Math.sin(t * 9) : 0.5 + 0.2 * Math.sin(t * 3);
    // wind-up before each attack pattern: the core swells and brightens, then snaps
    const w = b.tele > 0 && b.state === 'fight' ? 1 - b.tele / b.teleMax : 0;
    const wf = w > 0.7 ? 0.8 + 0.2 * Math.sin(t * 60) : 1;
    core.current.scale.setScalar((11 + pulse * 6 + w * w * 22) * wf);
    coreMat.opacity = Math.min(1, 0.35 + pulse * 0.4 + w * 0.5);
    light.current.intensity = 40 + pulse * 60 + w * w * 220;
    bossRing.current.visible = w > 0;
    if (w > 0) {
      bossRing.current.scale.setScalar(4 + (1 - w) * 26);
      bossRing.current.quaternion.copy(g.quaternion).invert().multiply(state.camera.quaternion);
      bossRingMat.opacity = 0.15 + 0.85 * w;
    }
    setFlash(model, b.flash > 0 ? 0.8 : 0, flashColor);
  });

  const half = def.length / 2;
  return (
    <>
    {/* outside the toggled group: a light that comes and goes would recompile every material */}
    <pointLight ref={light} color="#ff3a2a" distance={60} decay={1.6} intensity={0} />
    <group ref={group} visible={false}>
      <primitive object={model} />
      <sprite ref={core} material={coreMat} position={[0, 0.5, -half * 0.55]} />
      <mesh ref={bossRing} geometry={ringGeo} material={bossRingMat} position={[0, 0.5, -half * 0.55]} visible={false} />
      {[-8, -3, 3, 8].map((x) => (
        <EngineGlow key={x} position={[x, 0.8, half * 0.85]} color="#ff4a2a" scale={2.2} getPower={() => 1.2} />
      ))}
    </group>
    </>
  );
}

export default function AlienManager() {
  return (
    <>
      <EnemyPool type="wraith" />
      <EnemyPool type="raider" />
      <EliteShip />
    </>
  );
}
