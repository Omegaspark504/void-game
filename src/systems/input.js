// Mutable input state shared between the DOM listeners and the simulation.
// Kept outside React so reading it every frame causes no re-renders.
export const input = {
  keys: new Set(),
  mouse: { x: 0, y: 0, px: window.innerWidth / 2, py: window.innerHeight / 2 }, // x/y in NDC (-1..1), px/py in CSS pixels
  fire: false,
  lockQueued: false,
  novaQueued: false,
  boostQueued: false,
  novaBuffer: 0,
};

export function resetInput() {
  input.keys.clear();
  input.fire = false;
  input.lockQueued = false;
  input.novaQueued = false;
  input.boostQueued = false;
  input.novaBuffer = 0;
}

export const axis = () => {
  const k = input.keys;
  const x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
  return { x, fwd, boost: k.has('Space') };
};
