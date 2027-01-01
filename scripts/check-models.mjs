import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  let zeroN = 0, nanN = 0, total = 0, zeroT = 0, hasT = 0, degTri = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const n = prim.getAttribute('NORMAL'); const t = prim.getAttribute('TANGENT');
    if (n) { const el = []; for (let i = 0; i < n.getCount(); i++) { n.getElement(i, el); const l = Math.hypot(el[0], el[1], el[2]); total++; if (!(l > 1e-4)) zeroN++; if (el.some(Number.isNaN)) nanN++; } }
    if (t) { hasT++; const el = []; for (let i = 0; i < t.getCount(); i++) { t.getElement(i, el); if (!(Math.hypot(el[0], el[1], el[2]) > 1e-4)) zeroT++; } }
  }
  const mats = doc.getRoot().listMaterials().map(m => ({ name: m.getName(), normalTex: !!m.getNormalTexture(), emissive: m.getEmissiveFactor().map(x=>+x.toFixed(2)), exts: m.listExtensions().map(e => e.extensionName) }));
  console.log(f, JSON.stringify({ total, zeroN, nanN, tangentPrims: hasT, zeroT, mats }));
}
