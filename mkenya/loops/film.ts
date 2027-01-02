/** Draws one clip of Mkenya picture by picture on a clear background, lit as in scene.tsx. Used by render.mjs only. */
import { AnimationMixer, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, LinearSRGBColorSpace, NoToneMapping } from 'three';
import { loadMkenya } from '../../apps/web/src/mkenya/load';
const light = (c: string, i: number, x: number, y: number, z: number) => { const l = new DirectionalLight(c, i); l.position.set(x, y, z); return l; };
const m = await loadMkenya('/mkenya.bin');
(globalThis as any).clips = Object.fromEntries(m.clips.map((c) => [c.name, c.duration]));
(globalThis as any).film = async (name: string, w: number, h: number, fps: number, cam: { y: number; x: number; z: number; fov: number; turn: number }, seconds?: number) => {
  const gl = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); gl.setSize(w, h); gl.toneMapping = NoToneMapping; gl.setClearColor(0, 0); void LinearSRGBColorSpace;
  const s = new Scene(); s.add(new HemisphereLight('#fff6ee', '#ecd0c0', 2), light('#fff3ea', 2.2, -1.8, 3, 3.2), light('#e8efff', 0.9, 3, 1.6, 2), light('#ffffff', 1.4, 1.2, 2.6, -3), m.scene); m.scene.rotation.y = cam.turn; m.scene.traverse((o) => { o.frustumCulled = false; });
  const c = new PerspectiveCamera(cam.fov, w / h, 0.1, 30); c.position.set(cam.x, cam.y, cam.z); c.lookAt(cam.x, cam.y, 0);
  const mix = new AnimationMixer(m.scene), clip = m.clips.find((x) => x.name === name)!, a = mix.clipAction(clip); a.play(); const n = Math.round((seconds ?? clip.duration) * fps), out: string[] = [];
  for (let i = 0; i < n; i++) { mix.setTime((i / n) * (seconds ?? clip.duration)); gl.render(s, c); out.push(gl.domElement.toDataURL('image/png')); } mix.stopAllAction(); gl.dispose(); return out;
};
(globalThis as any).ready = true;
