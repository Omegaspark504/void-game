import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { SHIPS, QUALITY } from '../../config/gameConfig';
import { useGameStore } from '../../store/gameStore';
import { useShipModel } from './models';
import { playerShipTweak } from './shipMaterials';
import EngineGlow from './EngineGlow';
import { envFocus } from './SpaceEnvironment';
import { menuPose } from '../../systems/launch';

const look = new THREE.Vector3();
const want = new THREE.Vector3();

const DECK_X = -3.2;
const DECK_Y = -1.9;
const DECK_GLOW = new THREE.Color(0.35, 1.9, 2.8);

// Hangar landing deck: a dark hexagonal pad with a planar (mirror) reflection of the ship,
// blurred by surface roughness, ringed with HDR edge lights and lit from below.
function HangarDeck() {
  const ref = useRef();
  const quality = useGameStore((s) => s.settings.quality);
  const res = (QUALITY[quality] || QUALITY.high).reflector;
  useFrame(() => ref.current.position.set(DECK_X, DECK_Y, envFocus.pos.z));
  return (
    <group ref={ref}>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} receiveShadow>
        <circleGeometry args={[7.4, 6]} />
        {res > 0 ? (
          <MeshReflectorMaterial key={res} resolution={res} blur={[260, 80]} mixBlur={0.7} mixStrength={4.5} mixContrast={1.1}
            mirror={0.4} roughness={0.55} metalness={0.7} depthScale={0.6} minDepthThreshold={0.25} maxDepthThreshold={1.1}
            color="#0a0e15" />
        ) : (
          <meshStandardMaterial color="#0a0e15" metalness={0.8} roughness={0.3} />
        )}
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} position={[0, 0.01, 0]}>
        <ringGeometry args={[7.25, 7.4, 6, 1]} />
        <meshBasicMaterial color={DECK_GLOW} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} position={[0, 0.01, 0]}>
        <ringGeometry args={[4.6, 4.66, 6, 1]} />
        <meshBasicMaterial color={DECK_GLOW} toneMapped={false} transparent opacity={0.35} />
      </mesh>
      <pointLight position={[0, 0.6, 0]} intensity={7} distance={9} decay={2} color="#5cc8ff" />
    </group>
  );
}

// Backdrop for the main menu and hangar: the ship floats in space with a slow, gentle
// bob up and down (no mouse interaction).
const enginePower = () => 0.9;

export default function MenuScene({ shipId, mode = 'menu' }) {
  const def = SHIPS[shipId] || SHIPS.interceptor;
  const model = useShipModel(def, { tweak: playerShipTweak });
  const group = useRef();
  const spin = useRef(0);
  const camOffset = useRef(new THREE.Vector3(1, 1.6, 13));

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const hangar = mode === 'hangar';
    // travel into the screen, the way the ship is facing (as in the game)
    envFocus.dir = -1;
    envFocus.pos.z += 16 * dt * envFocus.dir;
    // stay inside one rebase period, like the game does, so a launch can start right here
    if (envFocus.pos.z < -4000) envFocus.pos.z += 4000;
    envFocus.speed = 16;
    envFocus.boosting = false;
    const f = envFocus.pos;
    const g = group.current;
    spin.current += dt * (hangar ? 0.35 : 0.12);
    // gentle float: a slow rise and fall, with the nose dipping very slightly in step
    const bob = Math.sin(t * 0.7);
    g.scale.setScalar(hangar ? 1 : 1.35);
    g.position.set(hangar ? DECK_X : 3.6, bob * 0.22 + (hangar ? 0.2 : -0.4), f.z);
    // menu: nose away from the viewer and turned left (toward the menu) far enough to show
    // the ship's right flank, with a slight left bank; engines toward us
    const baseYaw = hangar ? spin.current : 0.45;
    const baseBank = hangar ? 0 : 0.09;
    g.rotation.set(Math.cos(t * 0.7) * 0.025, baseYaw, baseBank + Math.sin(t * 0.5) * 0.03, 'YXZ');
    const cam = state.camera;
    const orbit = t * 0.05;
    // Ease the camera's offset (not its absolute position) so it never lags the drifting ship.
    if (hangar) want.set(Math.sin(orbit) * 1.2 - 3.2, 2.2, 10.5);
    else want.set(Math.sin(orbit) * 1.2 + 0.6, 1.6 + Math.sin(t * 0.2) * 0.4, 13);
    camOffset.current.lerp(want, 1 - Math.exp(-dt * 2));
    cam.position.set(camOffset.current.x, camOffset.current.y, f.z + camOffset.current.z);
    look.set(hangar ? 0.4 : 1.0, 0, f.z - 2); // hangar: aim right of the ship so it sits left of the panel
    cam.lookAt(look);
    cam.fov += (55 - cam.fov) * (1 - Math.exp(-dt * 3));
    cam.updateProjectionMatrix();

    // remember this exact framing for the launch into the game
    menuPose.valid = !hangar;
    menuPose.ship.set(g.position.x, g.position.y, 0);
    menuPose.quat.copy(g.quaternion);
    menuPose.scale = g.scale.x;
    menuPose.cam.set(cam.position.x, cam.position.y, cam.position.z - f.z);
    menuPose.look.set(look.x, look.y, look.z - f.z);
    menuPose.fov = cam.fov;
    menuPose.focusZ = f.z;
  });

  return (
    <>
    {mode === 'hangar' ? <HangarDeck /> : null}
    <group ref={group}>
      <primitive object={model} />
      {def.engines.map((e, i) => (
        <EngineGlow key={i} position={e} color="#47c9ff" scale={0.9} getPower={enginePower} light={i === 0} />
      ))}
      <pointLight position={[6, 4, 2]} intensity={30} distance={30} color="#9fd8ff" />
      <pointLight position={[-6, -2, -4]} intensity={18} distance={30} color="#ff9a6a" />
    </group>
    </>
  );
}
