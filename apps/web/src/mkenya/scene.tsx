import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type AnimationAction, AnimationMixer, CanvasTexture, type Group, LoopOnce, LoopRepeat, MathUtils, Matrix4, type Mesh, type Object3D, type PerspectiveCamera, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { type Loaded, loadMkenya } from './load';
import { type SceneProps, VIEWS } from './types';

const FADE = 0.35;
function Character({ model, animation, loop, face, still, onEnd, ...p }: SceneProps & { model: Loaded }) {
  const invalidate = useThree((s) => s.invalidate), added = useRef<Record<string, number>>({}), raw = useRef(new Map<Mesh, number[]>());
  const { root, mixer, faces, eyes } = useMemo(() => {
    const root = clone(model.scene) as Group, faces: Mesh[] = []; let eyes: Eyes | null = null;
    root.traverse((o) => { if (o instanceof SkinnedMesh) { o.frustumCulled = false; eyes ??= findEyes(o); if (o.morphTargetInfluences) { o.morphTargetInfluences = [...o.morphTargetInfluences]; faces.push(o); } } });
    return { root, mixer: new AnimationMixer(root), faces, eyes: eyes as Eyes | null };
  }, [model]);
  const now = useRef<AnimationAction | null>(null), end = useRef(onEnd); end.current = onEnd;
  useEffect(() => {
    const clip = model.clips.find((c) => c.name === animation); if (!clip) return;
    const a = mixer.clipAction(clip), once = !loop && animation !== 'Idle'; a.reset().setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = true; a.play();
    if (now.current && now.current !== a) a.crossFadeFrom(now.current, still ? 0 : FADE, false); now.current = a;
    if (still) { a.time = animation === 'Idle' ? 0 : clip.duration * 0.4; mixer.update(0); invalidate(); }   // less motion: hold one clear pose
    const done = (e: { action: AnimationAction }) => { if (e.action === a) end.current?.(animation); }; mixer.addEventListener('finished', done); return () => mixer.removeEventListener('finished', done);
  }, [animation, loop, mixer, model, still, invalidate]);
  useEffect(() => { invalidate(); }, [face, invalidate]);
  useEffect(() => () => { mixer.stopAllAction(); mixer.uncacheRoot(root); }, [mixer, root]);
  useFrame(({ camera }, dt) => {
    eyes?.eyes.forEach((e, i) => e.quaternion.copy(eyes.own[i]!));
    for (const [m, v] of raw.current) for (let i = 0; i < v.length; i++) m.morphTargetInfluences![i] = v[i]!;   // the clip only writes what changed, so give it back its own values first
    if (!still) mixer.update(Math.min(dt, 0.1));
    raw.current = new Map(faces.map((m) => [m, [...m.morphTargetInfluences!]]));
    const want: Record<string, number | undefined> = face ?? {};
    for (const n of new Set([...Object.keys(want), ...Object.keys(added.current)])) {
      const to = want[n] ?? 0, was = added.current[n] ?? 0, v = still ? to : was + (to - was) * Math.min(1, dt * 8); if (!to && v < 0.002) delete added.current[n]; else added.current[n] = v;
      for (const m of faces) { const i = m.morphTargetDictionary?.[n]; if (i !== undefined) m.morphTargetInfluences![i] = Math.min(1, m.morphTargetInfluences![i]! + v); }
    }
    if (eyes) { eyes.eyes.forEach((e, i) => eyes.own[i]!.copy(e.quaternion)); if (animation !== 'Thinking') lookAt(eyes, root, camera.position); }
  });
  return <group scale={p.scale} position={p.position} rotation-y={p.rotation}><primitive object={root} dispose={null} />{p.shadow && <Shadow />}</group>;
}
type Eyes = { head: Object3D; rest: Quaternion; eyes: Object3D[]; own: Quaternion[] };
function findEyes(m: SkinnedMesh): Eyes | null {
  const at = (n: string) => m.skeleton.bones.findIndex((b) => b.name === n), h = at('Head'), eyes = [at('Eye_L'), at('Eye_R')].map((i) => m.skeleton.bones[i]); if (h < 0 || !eyes[0] || !eyes[1]) return null;
  const rest = new Quaternion(); new Matrix4().copy(m.skeleton.boneInverses[h]!).invert().decompose(new Vector3(), rest, new Vector3());
  return { head: m.skeleton.bones[h]!, rest, eyes: eyes as Object3D[], own: eyes.map((e) => e!.quaternion.clone()) };
}
/** Her eyes find the visitor, as far as eyes can comfortably turn; the clip's own small glances stay on top. */
function lookAt({ head, rest, eyes }: Eyes, root: Object3D, camera: Vector3) {
  root.updateWorldMatrix(true, true); const inRoot = root.getWorldQuaternion(new Quaternion()).invert(), turned = inRoot.clone().multiply(head.getWorldQuaternion(new Quaternion())).multiply(rest.clone().invert());
  const d = camera.clone().sub(eyes[0]!.getWorldPosition(new Vector3())).applyQuaternion(inRoot).applyQuaternion(turned.invert()).normalize(), yaw = MathUtils.clamp(Math.atan2(d.x, d.z), -0.32, 0.32), pitch = MathUtils.clamp(Math.asin(d.y), -0.12, 0.12);
  const r = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -pitch)), local = rest.clone().invert().multiply(r).multiply(rest); for (const e of eyes) e.quaternion.premultiply(local);
}
/** A soft dark patch on the ground. It costs almost nothing, unlike real shadows. */
function Shadow() {
  const map = useMemo(() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 4, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,.42)'); r.addColorStop(0.5, 'rgba(0,0,0,.17)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new CanvasTexture(c); }, []);
  useEffect(() => () => map.dispose(), [map]);
  return <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, 0.04]}><planeGeometry args={[0.95, 0.62]} /><meshBasicMaterial map={map} transparent depthWrite={false} /></mesh>;
}
/** Points the camera, and steps back on a narrow screen so that her arms are never cut off. */
function Aim({ view }: Pick<SceneProps, 'view'>) {
  const { camera, size, invalidate } = useThree(), v = typeof view === 'string' ? VIEWS[view] : view, room = view === 'full' ? 0.62 : view === 'half' ? 0.8 : view === 'face' ? 0.85 : 0;
  useEffect(() => { const c = camera as PerspectiveCamera, [x, y, z] = v.position, [a, b, d] = v.target, back = Math.max(1, room / (size.width / size.height)); c.fov = v.fov; c.position.set(a + (x - a) * back, b + (y - b) * back, d + (z - d) * back); c.lookAt(a, b, d); c.updateProjectionMatrix(); invalidate(); }, [camera, size, v, room, invalidate]);
  return null;
}
/** Fetches her and gets her surfaces ready in the background, so that the page never freezes while she arrives. */
function Arrive({ src, set, onLost }: { src: string; set: (m: Loaded) => void; onLost: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => { let here = true; loadMkenya(src).then(async (m) => { await gl.compileAsync(m.scene, camera, scene); if (here) set(m); }).catch((e) => { console.warn('Mkenya:', e); if (here) onLost(); }); return () => { here = false; }; }, [src, set, onLost, gl, scene, camera]);
  return null;
}
/** Says she is ready once the graphics system has finished her first picture, not merely been asked for it. */
function Drawn({ onReady }: { onReady: () => void }) {
  const gl = useThree((s) => s.gl), told = useRef(false);
  useFrame(() => {
    if (told.current) return; told.current = true;
    setTimeout(() => { const c = gl.getContext() as WebGL2RenderingContext, done = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0); c.flush(); const ask = () => { if (!done || c.isContextLost() || c.getSyncParameter(done, c.SYNC_STATUS) === c.SIGNALED) { c.deleteSync(done); onReady(); } else setTimeout(ask, 50); }; ask(); });
  });
  return null;
}
/** Draws her, and never starts a picture before the last one is finished: on slow graphics they would pile up and the whole page would stop answering.
 *  On a slow device (under 20 pictures a second) she first changes to her light version, then is drawn slightly less sharp. */
const STEPS = [0, 1, 0.75];
function KeepUp({ slower, judge }: { slower: () => void; judge: boolean }) {
  const gl = useThree((s) => s.gl), advance = useThree((s) => s.advance);
  useEffect(() => {
    const c = gl.getContext() as WebGL2RenderingContext; let f = 0, last = 0, n = -2, time = 0, busy: WebGLSync | null = null;   // the first two pictures are not counted: they include setting up
    const tick = (now: number) => {
      f = requestAnimationFrame(tick); if (c.isContextLost()) return;
      if (busy) { if (c.getSyncParameter(busy, c.SYNC_STATUS) !== c.SIGNALED) return; c.deleteSync(busy); }
      const dt = Math.min((now - last) / 1000, 1); last = now; advance(now / 1000); busy = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0); c.flush();
      if (!judge || ++n <= 0) return; time += dt; const each = time / n;
      if (n >= 2 && each > 0.15 || n >= 8 && each > 0.05) { slower(); n = -2; time = 0; } else if (n > 90) n = time = 0;   // very slow is clear at once
    };
    f = requestAnimationFrame(tick); return () => { cancelAnimationFrame(f); if (busy) c.deleteSync(busy); };
  }, [gl, advance, slower, judge]);
  return null;
}
export default function Scene(p: SceneProps) {
  const { onReady, onLost, onSlow, src } = p, [model, set] = useState<Loaded | null>(null), [step, setStep] = useState(0), [drawn, setDrawn] = useState(false), up = useCallback(() => { setDrawn(true); onReady(); }, [onReady]), [waiting, setWaiting] = useState(false), slower = useCallback(() => { if (onSlow?.()) setWaiting(true); else setStep((n) => Math.min(n + 1, STEPS.length - 1)); }, [onSlow]), L = { ambient: 2, key: 2.2, fill: 0.9, rim: 1.4, colour: '#fff3ea', ...p.lights };
  useEffect(() => { setWaiting(false); }, [model]);   // she holds still while her light version arrives, so the page stays free
  return <Canvas flat dpr={step ? STEPS[step]! : [1, 2]} frameloop={p.run && p.still ? 'demand' : 'never'} gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }} camera={{ near: 0.1, far: 30 }} onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', onLost, { once: true })} style={{ background: p.background, pointerEvents: 'none' }}>
    <Aim view={p.view} />{p.run && !p.still && !waiting && <KeepUp slower={slower} judge={drawn} />}<hemisphereLight args={['#fff6ee', '#ecd0c0', L.ambient]} /><directionalLight position={[-1.8, 3, 3.2]} intensity={L.key} color={L.colour} /><directionalLight position={[3, 1.6, 2]} intensity={L.fill} color="#e8efff" /><directionalLight position={[1.2, 2.6, -3]} intensity={L.rim} />
    <Arrive src={src} set={set} onLost={onLost} />{model && <><Character {...p} model={model} /><Drawn onReady={up} /></>}
  </Canvas>;
}
