import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { world } from '../../systems/world';

const MAX_PLAYER = 260;
const MAX_ENEMY = 400;
const o = new THREE.Object3D();
const dir = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1);

// Bright, unlit, tone-mapping-exempt bolts so bloom makes them glow.
export default function ProjectileManager() {
  const pRef = useRef();
  const pGlow = useRef();
  const eRef = useRef();
  const eGlow = useRef();
  const res = useMemo(() => {
    const bolt = new THREE.CapsuleGeometry(0.12, 4.2, 4, 8).rotateX(Math.PI / 2);
    const boltGlow = new THREE.CapsuleGeometry(0.36, 5.2, 4, 8).rotateX(Math.PI / 2);
    const orb = new THREE.CapsuleGeometry(0.5, 2.6, 4, 10).rotateX(Math.PI / 2); // plasma bolt core
    const orbGlow = new THREE.CapsuleGeometry(1, 3.4, 4, 10).rotateX(Math.PI / 2);
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
    return {
      bolt, boltGlow, orb, orbGlow,
      pMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 4.2, 5.2), toneMapped: false }),
      pGlowMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.55, 1.1), opacity: 0.5, ...add }),
      eMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.4, 1.2), toneMapped: false }),
      eGlowMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.3, 0.06), opacity: 0.45, ...add }),
    };
  }, []);
  useEffect(() => () => Object.values(res).forEach((r) => r.dispose?.()), [res]);

  useFrame(() => {
    const P = world.player?.pos;
    if (!P) return;
    let n = 0;
    for (const s of world.pShots) {
      if (n >= MAX_PLAYER) break;
      o.position.set(s.x, s.y, P.z + s.rz);
      dir.set(s.vx, s.vy, s.vz).normalize();
      o.quaternion.setFromUnitVectors(FWD, dir);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      pRef.current.setMatrixAt(n, o.matrix);
      pGlow.current.setMatrixAt(n, o.matrix);
      n++;
    }
    pRef.current.count = pGlow.current.count = n;
    pRef.current.instanceMatrix.needsUpdate = pGlow.current.instanceMatrix.needsUpdate = true;

    let m = 0;
    const t = performance.now() * 0.02;
    for (const s of world.eShots) {
      if (m >= MAX_ENEMY) break;
      o.position.set(s.x, s.y, P.z + s.rz);
      dir.set(s.vx, s.vy, s.vz).normalize();
      o.quaternion.setFromUnitVectors(FWD, dir);
      const r = s.r * (0.88 + Math.sin(t + m) * 0.12);
      o.scale.set(r * 0.5, r * 0.5, r * 0.6);
      o.updateMatrix();
      eRef.current.setMatrixAt(m, o.matrix);
      o.scale.set(r * 0.75, r * 0.75, r * 0.75);
      o.updateMatrix();
      eGlow.current.setMatrixAt(m, o.matrix);
      m++;
    }
    eRef.current.count = eGlow.current.count = m;
    eRef.current.instanceMatrix.needsUpdate = eGlow.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={pRef} args={[res.bolt, res.pMat, MAX_PLAYER]} frustumCulled={false} />
      <instancedMesh ref={pGlow} args={[res.boltGlow, res.pGlowMat, MAX_PLAYER]} frustumCulled={false} />
      <instancedMesh ref={eRef} args={[res.orb, res.eMat, MAX_ENEMY]} frustumCulled={false} />
      <instancedMesh ref={eGlow} args={[res.orbGlow, res.eGlowMat, MAX_ENEMY]} frustumCulled={false} />
    </>
  );
}
