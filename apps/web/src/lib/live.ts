import { useEffect } from 'react';
import { qc } from './api';
import { BASE } from './base';
/** Refreshes the screen when the server says something changed. If the line drops, screens still refresh every 30 seconds. */
export function useLive() { useEffect(() => { let s: EventSource | null = null, t = 0; const start = () => { s = new EventSource(BASE + '/api/v1/stream'); s.onmessage = () => { clearTimeout(t); t = window.setTimeout(() => void qc.invalidateQueries({ predicate: (q) => !String(q.queryKey[0]).startsWith('/public') }), 250); }; }; start(); return () => { clearTimeout(t); s?.close(); }; }, []); }
