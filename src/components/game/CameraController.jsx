import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { world } from '../../systems/world';
import { camFx } from '../../systems/effects';
import { input } from '../../systems/input';
import { launch, camProgress } from '../../systems/launch';

const BASE_FOV = 68;
const desired = new THREE.Vector3();
const look = new THREE.Vector3();
const fromCam = new THREE.Vector3();
const fromLook = new THREE.Vector3();
const blendLook = new THREE.Vector3();

// Third-person chase camera: smoothed follow, banking, boost FOV and trauma-based shake.
export default function CameraController() {
  const { camera } = useThree();
  const pos = useRef(new THREE.Vector3(0, 3, 11)); // x, y world; z = offset behind ship
  const lookAt = useRef(new THREE.Vector3(0, 0, -40));
  const roll = useRef(0);
  const init = useRef(false);

  useEffect(() => {
    const onRebase = (dz) => { lookAt.current.z += dz; camera.position.z += dz; };
    world.rebaseListeners.add(onRebase);
    return () => world.rebaseListeners.delete(onRebase);
  }, [camera]);

  useFrame((state, rawDt) => {
    const p = world.player;
    if (!p) return;
    const dt = Math.min(rawDt, 0.05);
    const P = p.pos;
    const boostK = p.boosting ? 1 : 0;
    // Camera trails slightly so the ship drifts around the frame when steering.
    // x/y are smoothed in world space; z is smoothed as an offset behind the ship so the
    // camera never lags at high speed, while boosting still eases it back for a sense of speed.
    desired.set(P.x * 0.82 - p.vx * 0.05, P.y * 0.8 + 3.8 - p.vy * 0.03, 15.5 + boostK * 4.5 + (p.alive ? 0 : 12));
    if (!init.current) { pos.current.copy(desired); init.current = true; }
    const k = 1 - Math.exp(-dt * (p.alive ? 7 : 1.5));
    pos.current.x += (desired.x - pos.current.x) * k;
    pos.current.y += (desired.y - pos.current.y) * k;
    pos.current.z += (desired.z - pos.current.z) * (1 - Math.exp(-dt * 2.5));
    // Look ahead toward the reticle so aiming feels connected to the view.
    look.set(P.x * 0.9 + input.mouse.x * 6, P.y * 0.85 + input.mouse.y * 3 + 0.9, P.z - 45);
    if (!init.lookAt) { lookAt.current.copy(look); init.lookAt = true; }
    lookAt.current.lerp(look, 1 - Math.exp(-dt * 6));

    const t = state.clock.elapsedTime;
    const tr = camFx.trauma * camFx.trauma;
    const shake = tr * 0.9 + boostK * 0.04;
    camera.position.set(
      pos.current.x + (Math.sin(t * 47.3) + Math.sin(t * 23.1)) * 0.5 * shake,
      pos.current.y + (Math.sin(t * 41.7 + 1) + Math.sin(t * 19.3)) * 0.5 * shake,
      P.z + pos.current.z + camFx.kick * 0.6,
    );
    roll.current += (p.bank * 0.35 - roll.current) * (1 - Math.exp(-dt * 4));
    const targetFov = BASE_FOV + boostK * 14 + Math.min(p.speed, 80) * 0.05 + camFx.fovPunch;
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 4));

    if (launch.active) {
      // launch from the menu: start on the menu's framing (it travels with the ship) and
      // ease into the chase camera computed above
      const e = camProgress();
      const f = launch.from;
      fromCam.set(f.cam.x, f.cam.y, P.z + f.cam.z);
      fromLook.set(f.look.x, f.look.y, P.z + f.look.z);
      camera.position.lerpVectors(fromCam, camera.position, e);
      blendLook.lerpVectors(fromLook, lookAt.current, e);
      camera.lookAt(blendLook);
      camera.rotateZ((roll.current + Math.sin(t * 31) * tr * 0.04) * e);
      camera.fov = f.fov + (camera.fov - f.fov) * e;
    } else {
      camera.lookAt(lookAt.current);
      camera.rotateZ(roll.current + Math.sin(t * 31) * tr * 0.04);
    }
    camera.updateProjectionMatrix();
  });
  return null;
}
