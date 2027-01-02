import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import compress from '@fastify/compress';
import statics from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { type Role } from '@kbbf/shared';
import { env } from './env.js';
import { listener, sql } from './db.js';
import { COOKIE, mount, readSession } from './http.js';
import './routes/auth.js'; import './routes/public.js'; import './routes/donor.js'; import './routes/nurse.js'; import './routes/srbtc.js'; import './routes/rbtc.js'; import './routes/drives.js'; import './routes/admin.js'; import './routes/campaigns.js'; import './routes/mkenya.js';
import { knbtsApi } from './routes/oversight.js';

const DIST = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const mayHear = (role: Role, centre: string | null, topic: string) => {
  const [k, id] = topic.split(':');
  if (k === 'queue') return ['NURSE', 'PHLEBOTOMIST', 'KBBF_ADMIN'].includes(role); if (k === 'inbound' || k === 'lab') return role === 'KBBF_ADMIN' || (!!centre && id === centre);
  if (k === 'alerts') return true; if (k === 'inventory') return ['KBBF_ADMIN', 'RBTC', 'KNBTS', 'PS_OVERSIGHT'].includes(role); return false;
};
export async function build({ live = true } = {}) {
  const base = env.basePath, inside = (u: string) => u === base || u.startsWith(base + '/') || u.startsWith(base + '?');
  const app: FastifyInstance = Fastify({ rewriteUrl: (r) => { const u = r.url ?? '/'; if (!base || !inside(u)) return u; const rest = u.slice(base.length); return rest.startsWith('/') ? rest : '/' + rest; }, trustProxy: env.prod, bodyLimit: 512 * 1024, genReqId: () => randomUUID(), disableRequestLogging: true, logger: process.env.LOG === '0' ? false : { level: 'info' } });
  /** Sharing an address: pages live under the folder, so a page asked for without it is sent there. The health checks and the API answer at both. */
  if (base) app.addHook('onRequest', async (req, reply) => {
    const u = req.originalUrl; if (inside(u) || /^\/(api\/|healthz|readyz)/.test(u) || !['GET', 'HEAD'].includes(req.method)) return;
    if (u === '/sw.js') return reply.type('text/javascript').header('cache-control', 'no-cache').send("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil(self.registration.unregister().then(()=>self.clients.matchAll({type:'window'})).then((l)=>l.forEach((c)=>c.navigate(c.url)))));"); // retires the copy a browser saved before the move
    return reply.redirect(base + (u.startsWith('//') ? '/' : u), 302);
  });
  await app.register(cookie); await app.register(compress, { global: true });
  app.addHook('onSend', async (req, reply) => {
    reply.headers({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(self), geolocation=(self), microphone=()', 'x-request-id': req.id, ...(env.testSystem ? { 'x-robots-tag': 'noindex' } : {}),
      'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'", ...(env.prod ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}) });
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
  });
  // The route pattern only: never the address, body or person, because those can carry identity or health data
  app.addHook('onResponse', async (req, reply) => { if (req.url.startsWith('/api/') && !req.url.endsWith('/stream')) req.log.info({ reqId: req.id, m: req.method, r: req.routeOptions.url, s: reply.statusCode, ms: Math.round(reply.elapsedTime) }); });
  app.get('/healthz', async (req) => { if (req.headers['user-agent']?.startsWith('pg_net')) req.log.info({ keepAwake: true }); return { ok: true }; });   // the database's own visit, see db/keep-awake.sql
  app.get('/readyz', async (_q, reply) => { try { const [b] = await sql`select finished_at>now()-interval '2 minutes' as ok from bms.job_runs where job='heartbeat'`; return reply.code(b?.ok ? 200 : 503).send({ database: true, worker: !!b?.ok }); } catch { return reply.code(503).send({ database: false }); } });
  knbtsApi(app); await mount(app);

  const ears = new Set<(topic: string) => void>();
  if (live) { const l = listener(); void l.listen('bms', (t) => ears.forEach((f) => f(t))).catch(() => app.log.warn('live updates off, screens refresh every 30 seconds')); app.addHook('onClose', async () => { await l.end({ timeout: 1 }); }); }
  app.get('/api/v1/stream', async (req, reply) => {
    const u = await readSession(req.cookies[COOKIE], false); if (!u || (u.mfa_required && !u.mfa_passed)) return reply.code(401).send({ code: 'UNAUTHENTICATED' });
    reply.hijack(); reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' }); reply.raw.write('retry: 5000\n\n');
    const f = (t: string) => { if (mayHear(u.role, u.centre_id, t)) reply.raw.write(`data: ${t}\n\n`); }; ears.add(f); const ping = setInterval(() => reply.raw.write(': ping\n\n'), 25_000);
    const recheck = setInterval(async () => { if (!(await readSession(req.cookies[COOKIE], false).catch(() => u))) reply.raw.end(); }, 60_000); req.raw.on('close', () => { ears.delete(f); clearInterval(ping); clearInterval(recheck); });
  });
  // A .bin is already gzipped (Mkenya's 3D files). Naming it so keeps the compressor from touching it.
  if (existsSync(DIST)) await app.register(statics, { root: DIST, wildcard: true, setHeaders: (r, p) => { r.header('cache-control', /assets/.test(p) ? 'public, max-age=31536000, immutable' : /\/(img|mkenya)\//.test(p) ? 'public, max-age=86400' : 'no-cache'); if (p.endsWith('.bin')) r.header('content-type', 'application/gzip'); } });
  app.setNotFoundHandler((req, reply) => { if (req.url.startsWith('/api/') || req.method !== 'GET' || !existsSync(DIST)) return reply.code(404).send({ code: 'NOT_FOUND', message: 'We could not find that.', action: 'Go back and try again.' }); return reply.header('cache-control', 'no-cache').sendFile('index.html'); });
  app.setErrorHandler((e: any, _q, reply) => reply.code(e.statusCode && e.statusCode < 500 ? e.statusCode : 500).send({ code: 'INVALID', message: 'That request could not be read.', action: 'Refresh the page and try again.' }));
  return app;
}
