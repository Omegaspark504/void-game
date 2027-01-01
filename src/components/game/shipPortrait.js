// Renders a still "portrait" of the player's ship (its real model, current paint and all)
// for the HUD card. Uses a short-lived offscreen renderer, then throws it away.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export function renderShipPortrait(model, size = 256) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.add(new THREE.HemisphereLight('#cfe8ff', '#20101a', 0.9));
  const key = new THREE.DirectionalLight('#ffffff', 2.4);
  key.position.set(-4, 6, -3);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#5fd4ff', 2.2);
  rim.position.set(5, 2, 6);
  scene.add(rim);

  const ship = model.clone(true);
  ship.position.set(0, 0, 0);
  ship.rotation.set(0, 0, 0);
  ship.scale.setScalar(1);
  ship.visible = true;
  scene.add(ship);
  // frame it: three-quarter view from the front-left, slightly above
  const box = new THREE.Box3().setFromObject(ship);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const dir = new THREE.Vector3(-0.75, 0.55, -1).normalize();
  cam.position.copy(centre).addScaledVector(dir, radius / Math.sin(THREE.MathUtils.degToRad(15)) * 0.86);
  cam.lookAt(centre);

  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');

  env.dispose();
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return url;
}
