# VOID - A Space shooter Gamer

A cinematic roguelite space shooter that runs in the browser. Fly an interceptor through asteroid fields, fight waves of alien fighters, survive the Elite every fifth wave, and build your ship up with upgrades as the threat level climbs.

**Live link :** https://void-space-game.vercel.app

## Features

- **Full 3D space combat** built with React Three Fiber: nebula skybox, glowing ringed planets, dense asteroid fields, bloom, god rays, motion blur and colour grading.
- **Waves and the Elite:** enemy waves that get tougher every five waves, with an Elite boss fight (and an enraged second phase) at the end of each cycle.
- **Roguelite upgrades:** pick one of three upgrades between waves; power-up orbs drop in combat (rapid fire, multi-shot, repairs, shields).
- **Nitro:** boost fuel refills only by breaking asteroids and destroying ships, so you have to stay aggressive.
- **Nova Blast (Q):** a radial ability with lightning arcs to everything it catches and a screen-space shockwave.
- **Chain multiplier:** kill quickly to heat up your score multiplier before the timer runs out.
- **Living space:** huge creatures drift past in the background, with spatial audio that swells as they approach.
- **Hangar:** repaint your ship's panels.
- **Adaptive audio:** engine sound that follows your speed, enemy engine hums with distance and Doppler, a low-hull alarm, an ominous build before the Elite arrives, and tension tracks layered over the soundtrack.
- **Graphics settings** (low / medium / high) and volume controls.

## Controls

| Action | Key |
| --- | --- |
| Accelerate / slow down | `W` `S` or `↑` `↓` |
| Strafe | `A` `D` or `←` `→` |
| Aim and steer | Mouse |
| Fire (hold) | Left click |
| Lock / unlock target | Right click |
| Boost | `Space` |
| Nova Blast | `Q` |
| Pick an upgrade | `1` `2` `3` |
| Pause / back | `Esc` |

## Tech stack

- [React](https://react.dev) + [Vite](https://vite.dev)
- [Three.js](https://threejs.org) via [React Three Fiber](https://r3f.docs.pmnd.rs) and [Drei](https://github.com/pmndrs/drei)
- [postprocessing](https://github.com/pmndrs/postprocessing) for bloom, god rays, ambient occlusion and the custom motion blur / colour grade passes
- [Zustand](https://github.com/pmndrs/zustand) for game state
- [Howler.js](https://howlerjs.com) for audio
- [Lucide](https://lucide.dev) icons

## Running locally

Requires Node.js 18 or newer.

```bash
npm install
npm run dev       # start the dev server
npm run build     # production build into dist/
npm run preview   # serve the production build
```

## Project structure

```
src/
  components/game/   3D scene: ships, enemies, asteroids, planets, effects, post-processing
  components/ui/     menus, HUD, hangar, upgrade picker
  systems/           simulation, combat, waves, spawning, scoring, audio
  config/            gameplay tuning (ships, enemies, waves, upgrades)
  store/             Zustand store and saved settings/records
  styles/            menu and HUD styles
public/
  models/            optimised .glb models
  audio/             sound effects, loops and music
scripts/             model optimisation tooling
```

The `public/` folder holds the game-ready, optimised copies of the 3D models and audio. The large original source files are kept out of the repository.

## Credits

- Background music: "Hitman" by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0.
- 3D models and sound effects belong to their respective creators and are used here for a non-commercial project.
