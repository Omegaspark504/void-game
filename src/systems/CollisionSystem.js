// Cheap analytic collision tests. Gameplay objects are spheres; fast projectiles are
// tested as swept segments so they never tunnel through targets between frames.

export function sphereHit(ax, ay, az, ar, bx, by, bz, br) {
  const dx = ax - bx, dy = ay - by, dz = az - bz, r = ar + br;
  return dx * dx + dy * dy + dz * dz <= r * r;
}

// Segment p0->p1 against sphere (c, r). Returns true on intersection.
export function segmentSphere(x0, y0, z0, x1, y1, z1, cx, cy, cz, r) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const fx = x0 - cx, fy = y0 - cy, fz = z0 - cz;
  const a = dx * dx + dy * dy + dz * dz;
  let t = a > 1e-9 ? -(fx * dx + fy * dy + fz * dz) / a : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = fx + dx * t, py = fy + dy * t, pz = fz + dz * t;
  return px * px + py * py + pz * pz <= r * r;
}

export const dist2 = (ax, ay, az, bx, by, bz) => {
  const dx = ax - bx, dy = ay - by, dz = az - bz;
  return dx * dx + dy * dy + dz * dz;
};
