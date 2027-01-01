// Builds web-ready copies of the source ships (/ships) and planets (/planets) into /public/models.
// Originals are never modified. Run: npm run models
import { execFileSync } from 'node:child_process';
import { statSync, unlinkSync } from 'node:fs';

const jobs = [
  ['ships/space_fighter.glb', 'public/models/fighter.glb', 1024],
  ['ships/ajf-12_dvergr.glb', 'public/models/dvergr.glb', 1024],
  ['ships/spaceship__low_poly.glb', 'public/models/raider.glb', 512],
  ['ships/spaceship.glb', 'public/models/elite.glb', 1024],
  // "Various Planets" by feivelyn (Sketchfab), CC BY 4.0. Credited in Settings.
  ['planets/various_planets.glb', 'public/models/planets.glb', 1024],
  // "Creature Evolution #1/#2" by alexalbinyana (Sketchfab), CC BY 4.0. Credited in Settings.
  // Spec-gloss materials: converted to metal-rough first (three.js no longer reads spec-gloss).
  ['creatures/creature_evolution_1.glb', 'public/models/creature1.glb', 512, ['--simplify', 'false'], true],
  ['creatures/creature_evolution_2.glb', 'public/models/creature2.glb', 512, ['--simplify', 'false'], true],
];

for (const [src0, out, size, extra = ['--simplify', 'false'], specGloss = false] of jobs) {
  let src = src0;
  if (specGloss) {
    src = out.replace(/\.glb$/, '.metalrough.tmp.glb');
    execFileSync('npx', ['gltf-transform', 'metalrough', src0, src], { stdio: 'inherit' });
  }
  execFileSync('npx', ['gltf-transform', 'optimize', src, out,
    '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(size),
    ...extra], { stdio: 'inherit' });
  if (specGloss) unlinkSync(src);
  console.log(`${out}: ${(statSync(out).size / 1e6).toFixed(2)} MB`);
}
