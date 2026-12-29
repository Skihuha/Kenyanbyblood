/** Makes the dotted map of Kenya behind the front page from the county shapes. Run it again only if the shapes change. */
import { readFileSync, writeFileSync } from 'node:fs';
const src = new URL('../apps/web/src/', import.meta.url), counties = JSON.parse(readFileSync(new URL('kenya-map.json', src), 'utf8')), STEP = 21;
const rings = counties.flatMap((c) => c.d.split('M').filter(Boolean).map((r) => r.replace('Z', '').split('L').map((p) => p.trim().split(/[ ,]+/).map(Number))));
const inside = (x, y, r) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, d] = r[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) on = !on; } return on; };
const dots = []; for (let row = 0, y = 4; y < 706; y += STEP * 0.866, row++) for (let x = (row % 2) * (STEP / 2); x < 588; x += STEP) if (rings.some((r) => inside(x, y, r))) dots.push(Math.round(x), Math.round(y));
writeFileSync(new URL('kenya-dots.json', src), JSON.stringify({ dots, at: Object.fromEntries(counties.map((c) => [c.name, [Math.round(c.cx), Math.round(c.cy)]])) }) + '\n'); console.log(dots.length / 2, 'dots');
