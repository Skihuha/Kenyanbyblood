/** 500 people at once for 20 seconds against a running test system. `node --import tsx scripts/load.ts http://localhost:8090` */
const base = process.argv[2] ?? 'http://localhost:8090', USERS = 500, SECONDS = 20, times: Record<string, number[]> = {}; let failed = 0;
const as = (k: string) => ({ headers: { cookie: `__Host-kbbf=e2e-${k}` } });
const MIX: [string, object][] = [['/', {}], ['/api/v1/public/events', {}], ['/api/v1/public/centres', {}], ['/api/v1/public/events', {}], ['/api/v1/donor/home', as('donor')], ['/api/v1/nurse/events', as('nurse1')], ['/api/v1/srbtc/home', as('sub.kilifi')], ['/api/v1/rbtc/home', as('lab.nairobi')], ['/api/v1/admin/overview', as('admin')], ['/api/v1/oversight', as('ps')], ['/api/v1/oversight/record', as('ps')]];
const end = Date.now() + SECONDS * 1000;
await Promise.all(Array.from({ length: USERS }, async (_, i) => { await new Promise((r) => setTimeout(r, Math.random() * 2000)); while (Date.now() < end) { const [u, o] = MIX[(i++) % MIX.length]!, t = performance.now(); try { const r = await fetch(base + u, o); await r.arrayBuffer(); if (!r.ok) { failed++; if (failed < 4) console.log(r.status, u); } (times[u] ??= []).push(performance.now() - t); } catch { failed++; } await new Promise((r) => setTimeout(r, 1000 + Math.random() * 2000)); } }));
for (const [u, l] of Object.entries(times)) { l.sort((a, b) => a - b); console.log(u.padEnd(30), String(l.length).padStart(6), 'median', Math.round(l[l.length >> 1]!), 'ms   95%', Math.round(l[Math.floor(l.length * 0.95)]!), 'ms'); }
console.log('failed', failed); process.exit(failed ? 1 : 0);
