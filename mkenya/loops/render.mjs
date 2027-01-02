/** Films Mkenya's clips into folders of PNG pictures. Then pack.py makes the small moving pictures the tours use. Run from the repo: node mkenya/loops/render.mjs <out folder> */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright'), out = process.argv[2], repo = new URL('../../', import.meta.url).pathname;
const v = await createServer({ root: repo + 'mkenya/loops', configFile: false, logLevel: 'error', server: { port: 8197, fs: { allow: [repo] }, hmr: false } }); await v.listen();
const HALF = { x: 0.05, y: 1.29, z: 3.3, fov: 16.94, turn: -0.2 }, FACE = { x: 0.01, y: 1.47, z: 2.2, fov: 11.5, turn: -0.12 };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await Promise.all([['wave', 'Wave', HALF], ['talk', 'Talking', HALF], ['point', 'Pointing', HALF], ['cheer', 'Celebrating', { ...HALF, x: 0.02, y: 1.31, fov: 19.3 }], ['face', 'Idle', FACE]].map(async ([file, clip, cam]) => {
  const p = await b.newPage(); await p.route('**/mkenya.bin', (r) => r.fulfill({ body: readFileSync(repo + 'apps/web/public/mkenya/mkenya.bin') })); p.on('pageerror', (e) => console.log(file, e.message)); await p.goto('http://localhost:8197/'); await p.waitForFunction('globalThis.ready', null, { timeout: 60000 }); if (file === 'wave') console.log(await p.evaluate('clips'));
  const l = await p.evaluate(([c, f, k]) => film(c, f === 'face' ? 192 : 320, f === 'face' ? 192 : 290, f === 'face' ? 1 : 12, k, f === 'face' ? 1 : undefined), [clip, file, cam]); mkdirSync(`${out}/${file}`, { recursive: true }); l.forEach((d, i) => writeFileSync(`${out}/${file}/${String(i).padStart(3, '0')}.png`, Buffer.from(d.split(',')[1], 'base64'))); console.log(file, l.length);
})); await b.close(); await v.close();
