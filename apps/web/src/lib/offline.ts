import Dexie, { type Table } from 'dexie';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { type Any, ApiError, api, get, qc, uuid } from './api';

/** What a phone keeps for work without signal. Everything readable is encrypted with a key that the browser will use but never hand over. */
export interface Op { id: string; seq?: number; user: string; kind: string; method: string; url: string; body: Any; at: string; label: string }
interface Sealed { iv: Uint8Array; data: ArrayBuffer }
class Store extends Dexie { keys!: Table<{ id: string; key: CryptoKey }, string>; packs!: Table<{ id: string; user: string; at: string; box: Sealed }, string>; outbox!: Table<{ seq?: number; id: string; user: string; box: Sealed }, number>; constructor() { super('kbbf'); this.version(1).stores({ keys: 'id', packs: 'id,user', outbox: '++seq,id,user' }); } }
const db = new Store(); let keyP: Promise<CryptoKey> | null = null;
const key = () => (keyP ??= db.transaction('rw', db.keys, async () => (await db.keys.get('main'))?.key).then(async (k) => { if (k) return k; const n = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); try { await db.keys.add({ id: 'main', key: n }); return n; } catch { return (await db.keys.get('main'))!.key; } }));
const seal = async (v: unknown): Promise<Sealed> => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(v))) }; };
const open = async <T,>(b: Sealed): Promise<T> => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.iv as BufferSource }, await key(), b.data)));

export interface Sync { online: boolean; ops: Op[]; syncing: boolean; done: number; total: number; savedAt: number; told: { label: string; message: string }[] }
let s: Sync = { online: navigator.onLine, ops: [], syncing: false, done: 0, total: 0, savedAt: 0, told: [] }; const subs = new Set<() => void>(); const put = (p: Partial<Sync>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
export const useSync = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => s); export const syncState = () => s; export const clearTold = () => put({ told: [] });
let me = ''; export async function startOffline(user: string) { me = user; put({ ops: await load() }); void flush(); }
const load = async () => Promise.all((await db.outbox.where('user').equals(me).sortBy('seq')).map(async (r) => ({ ...(await open<Op>(r.box)), seq: r.seq })));
window.addEventListener('online', () => { put({ online: true }); void flush(); }); window.addEventListener('offline', () => put({ online: false })); setInterval(() => { if (s.ops.length && !s.syncing) void flush(); }, 15_000);

/** Reads from the server, remembers the answer, and falls back to what is remembered when there is no signal. */
export async function remembered<T = Any>(url: string): Promise<T & { _saved?: string }> {
  try { const r = await get<Any>(url); if (!s.online) put({ online: true }); if (me) await db.packs.put({ id: me + url, user: me, at: new Date().toISOString(), box: await seal(r) }).catch(() => {}); return r; }
  catch (e) { if (!(e as ApiError).offline) throw e; put({ online: false }); const p = await db.packs.get(me + url); if (!p) throw e; return { ...(await open<Any>(p.box)), _saved: p.at }; }
}
export const useRemembered = <T = Any,>(url: string | null, every = 30_000) => useQuery<T & { _saved?: string }>({ queryKey: [url ?? 'none'], enabled: !!url, queryFn: () => remembered<T>(url!), refetchInterval: every, networkMode: 'always' });

/** Sends now if it can. Without signal, or while older work is still waiting, it joins the line so order is kept. */
export async function submit<T = Any>(o: { kind: string; method?: string; url: string; body: Any; label: string }): Promise<T & { queued?: boolean }> {
  const op: Op = { id: uuid(), user: me, method: 'POST', at: new Date().toISOString(), ...o };
  if (!s.ops.length) try { const r = await api<Any>(op.method, op.url, op.body, { key: op.id }); if (!s.online) put({ online: true }); /* The next page must see the new state, or it would send the person back. */ await Promise.race([qc.invalidateQueries(), new Promise((ok) => setTimeout(ok, 4000))]); return r; } catch (e) { if (!(e as ApiError).offline) throw e; put({ online: false }); }
  await db.outbox.add({ id: op.id, user: me, box: await seal(op) }); put({ ops: await load() }); void flush(); return { queued: true } as T & { queued: boolean };
}
let running = false;
export async function flush() {
  if (running || !me) return; running = true; let n = 0; put({ total: s.ops.length, done: 0 });
  try { for (;;) {
    const op = (await load())[0]; if (!op) break; put({ syncing: true });
    try {
      const r = await api<Any>(op.method, op.url, op.body, { key: op.id, offline: true, clientTime: op.at, quiet: true });
      if (r?.remap) for (const o of (await load()).slice(1)) { const j = JSON.stringify(o); if (j.includes(r.remap.from)) await db.outbox.update(o.seq!, { box: await seal(JSON.parse(j.replaceAll(r.remap.from, r.remap.to))) }); }
    } catch (e) { const x = e as ApiError; if (x.offline) { put({ online: false }); break; } if (!x.extra?.conflict) { if (x.code === 'UNAUTHENTICATED') void qc.invalidateQueries({ queryKey: ['/me'] }); break; } put({ told: [...s.told, { label: op.label, message: x.message }] }); }
    await db.outbox.delete(op.seq!); n++; put({ ops: await load(), done: n, online: true });
  } } finally { running = false; put({ syncing: false, ...(n && !s.ops.length ? { savedAt: Date.now() } : {}) }); if (n) void qc.invalidateQueries(); }
}
/** Signing out clears what was remembered. Unsent work stays, encrypted, for the same person. */
export async function forget() { await db.packs.where('user').equals(me).delete().catch(() => {}); me = ''; put({ ops: [], told: [] }); }
export const packTime = async (url: string) => (await db.packs.get(me + url))?.at ?? null;
/** Saves of one draft run in order and only the newest is kept, so a slow old save never replaces a newer one or brings back a cleared draft. */
const turns = new Map<string, { n: number; p: Promise<unknown> }>();
function inTurn(k: string, job: () => Promise<unknown>) { const t = turns.get(k), n = (t?.n ?? 0) + 1, p = (t?.p ?? Promise.resolve()).catch(() => {}).then(() => (turns.get(k)!.n === n ? job() : undefined)); turns.set(k, { n, p }); return p; }
export async function draft<T>(id: string, v?: T | null): Promise<T | null> { const k = 'draft:' + id; if (v === undefined) { const p = await db.packs.get(k); if (!p) return null; if (Date.now() - Date.parse(p.at) > 864e5) { await db.packs.delete(k); return null; } return open<T>(p.box).catch(() => null); } await inTurn(k, async () => (v === null ? db.packs.delete(k) : db.packs.put({ id: k, user: 'draft', at: new Date().toISOString(), box: await seal(v) }))); return null; }
