import * as THREE from 'three';

// Menu -> game hand-off. The menu scene records where its ship and camera are every
// frame (relative to the travelling focus point). When a run starts from the menu, the
// game begins from exactly that pose and blends into the normal chase view: the ship
// swings round to face forward, lunges ahead on afterburner, and the camera rises in
// behind it. The HUD boots up once the launch is over.

export const LAUNCH_TIME = 1.8; // seconds
const LUNGE = 7; // how far the ship surges ahead of its sim position mid-launch

export const menuPose = {
  valid: false,
  ship: new THREE.Vector3(),
  quat: new THREE.Quaternion(),
  scale: 1,
  cam: new THREE.Vector3(),
  look: new THREE.Vector3(),
  fov: 55,
  focusZ: 0,
};

export const launch = {
  active: false,
  t: 0,
  from: { ship: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1, cam: new THREE.Vector3(), look: new THREE.Vector3(), fov: 55 },
};

export function beginLaunch() {
  if (!menuPose.valid) return false;
  const f = launch.from;
  f.ship.copy(menuPose.ship);
  f.quat.copy(menuPose.quat);
  f.scale = menuPose.scale;
  f.cam.copy(menuPose.cam);
  f.look.copy(menuPose.look);
  f.fov = menuPose.fov;
  launch.t = 0;
  launch.active = true;
  return true;
}

export function cancelLaunch() {
  launch.active = false;
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const smooth = (x) => x * x * (3 - 2 * x);

// ship: a touch quicker than the camera, so the camera visibly catches up with it
export const shipProgress = () => easeInOut(clamp01(launch.t / (LAUNCH_TIME * 0.85)));
export const camProgress = () => smooth(clamp01((launch.t - 0.1) / (LAUNCH_TIME - 0.1)));
// afterburner strength during the launch: full, then easing off at the end
export const launchBoost = () => {
  if (!launch.active) return 0;
  const x = launch.t / LAUNCH_TIME;
  return x < 0.65 ? 1 : clamp01((1 - x) / 0.35);
};

const tmpQ = new THREE.Quaternion();

// Bends the ship's game pose (pos, quat) toward the menu pose while launching.
// Returns the scale to draw the ship at.
export function applyLaunchPose(pos, quat) {
  if (!launch.active) return 1;
  const e = shipProgress();
  const f = launch.from;
  pos.x += f.ship.x * (1 - e);
  pos.y += f.ship.y * (1 - e);
  pos.z -= Math.sin(Math.PI * e) * LUNGE;
  tmpQ.copy(quat);
  quat.slerpQuaternions(f.quat, tmpQ, e);
  return f.scale + (1 - f.scale) * e;
}
