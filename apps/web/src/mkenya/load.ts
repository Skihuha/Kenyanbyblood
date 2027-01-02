/** Fetches Mkenya once and shares her between every place she appears. The files are gzipped GLBs, unpacked by the browser itself, so no extra decoder is needed. */
import type { AnimationClip, Group } from 'three';
import { TextureLoader } from 'three';
import { type GLTFParser, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type Loaded = { scene: Group; clips: AnimationClip[] };
const kept = new Map<string, Promise<Loaded>>();

/** Accepts a plain .glb or a gzipped one, by looking at how the file starts. */
async function bytes(url: string) {
  const r = await fetch(url); if (!r.ok) throw new Error(`Mkenya could not be loaded (${r.status})`);
  const b = await r.arrayBuffer(), [x, y] = new Uint8Array(b, 0, 2); if (x !== 0x1f || y !== 0x8b) return b;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
/** Pictures are read through an <img>, which works under a strict content security policy. */
const plainPictures = (parser: GLTFParser) => { parser.textureLoader = new TextureLoader(parser.options.manager); return { name: 'plain-pictures' }; };

export function loadMkenya(url: string) {
  let p = kept.get(url); if (p) return p;
  p = bytes(url).then((b) => new GLTFLoader().register(plainPictures).parseAsync(b, '')).then((g) => ({ scene: g.scene, clips: g.animations }));
  p.catch(() => kept.delete(url)); kept.set(url, p); return p;   // a failed download can be tried again
}
