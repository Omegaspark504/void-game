// Pseudo-random distribution (PRD). Each failed roll raises the next roll's chance, so
// long dry streaks (and lucky clumps) become rare while the long-run average stays at
// the nominal probability. Used for crits and power-up drops.
const cache = new Map();

// Average success rate produced by increment C.
function rateFromC(C) {
  let before = 0;
  let expected = 0;
  const maxN = Math.ceil(1 / C);
  for (let n = 1; n <= maxN; n++) {
    const pN = Math.min(1, n * C) * (1 - before);
    before += pN;
    expected += n * pN;
  }
  return 1 / expected;
}

export function prdConstant(p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const key = Math.round(p * 1000);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const target = key / 1000;
  let lo = 0;
  let hi = target;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (rateFromC(mid) > target) hi = mid;
    else lo = mid;
  }
  const C = (lo + hi) / 2;
  cache.set(key, C);
  return C;
}

// Rolls with chance p, tracking consecutive failures in state[key].
export function prdRoll(state, key, p) {
  if (p <= 0) return false;
  const n = (state[key] || 0) + 1;
  if (Math.random() < prdConstant(p) * n) {
    state[key] = 0;
    return true;
  }
  state[key] = n;
  return false;
}
