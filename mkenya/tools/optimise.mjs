/** node optimise.mjs <folder with raw.glb and raw-lite.glb> : makes the small files the websites use. Smaller numbers, WebP pictures, nothing said twice, then gzip. */
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { dedup, prune, quantize, resample, textureCompress, weld } from '@gltf-transform/functions'; import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), from = process.argv[2] ?? '.', here = path.dirname(new URL(import.meta.url).pathname), models = path.join(here, '../web'), site = path.join(here, '../../apps/web/public/mkenya');
for (const [raw, name, size] of [['raw.glb', 'mkenya', 1024], ['raw-lite.glb', 'mkenya-lite', 512]]) {
  const d = await io.read(path.join(from, raw)), web = (slots, px, quality) => textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [px, px], quality, slots });
  for (const a of d.getRoot().listAccessors()) a.setSparse(false);   // sparse storage lost some of the face shapes
  await d.transform(dedup(), resample({ tolerance: 2e-4 }), prune(), weld(), web(/^(?!normal)/, size, 88), web(/^normal/, 256, 88), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }));
  const b = await io.writeBinary(d), face = (await io.readBinary(b)).getRoot().listMeshes().find((m) => m.getName() === 'Face');
  face.getExtras().targetNames.forEach((n, i) => { if (!face.listPrimitives().some((p) => p.getMaterial().getName() === 'MK_Skin_Face' && p.listTargets()[i].getAttribute('POSITION').getArray().some((v) => v))) throw new Error(`The skin does not move for ${n}`); });
  const z = zlib.gzipSync(b, { level: 9 }); fs.writeFileSync(path.join(models, name + '.glb'), b); fs.writeFileSync(path.join(site, name + '.bin'), z); console.log(name, d.getRoot().listAnimations().map((a) => a.getName()).join(' '), `${(b.length / 1e6).toFixed(2)} MB, sent as ${(z.length / 1e6).toFixed(2)} MB`);
}
