/** Lists the English a donor can see. Used once per wording change to keep the Swahili dictionary complete. */
import { readFileSync } from 'node:fs';
const F = ['pages/donor.tsx', 'pages/public.tsx', 'pages/auth.tsx', 'health.tsx', 'shell.tsx', 'me.tsx', 'ui.tsx', 'visuals.tsx', 'forms.tsx', 'charts.tsx', 'drive-calendar.tsx', 'pages/visit.tsx', 'pages/shared.tsx', 'guide/index.tsx', 'guide/her.tsx', 'lib/format.ts'], out = new Set();
export const words = () => { for (const f of F) { const s = readFileSync(new URL('../apps/web/src/' + f, import.meta.url), 'utf8'), add = (x) => { x = x?.replace(/\\'/g, "'").trim(); if (x && /[a-z]{2}/.test(x) && !/^[a-z-]+(:|$)|[<>#]|\$\{|=>|^\/|^[a-z]+[-_/.][\w-]|px|rounded|flex|className/.test(x)) out.add(x); };
  if (f === 'health.tsx') for (const m of s.matchAll(/'([A-Z][^'\n]{3,})'/g)) add(m[1]);
  for (const m of s.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1]); for (const m of s.matchAll(/\bt\(\s*"([^"]*)"/g)) add(m[1]);
  for (const m of s.matchAll(/\b(?:title|label|text|sub|hint|yes|no|empty|why|l|placeholder)(?:=|: ?)\{?(?:"([^"]+)"|'((?:[^'\\]|\\.)+)')/g)) add(m[1] ?? m[2]);
  for (const m of s.matchAll(/<(?:Btn|LinkBtn|OutBtn|FileBtn|Tick|Pill|L|CallKbbf)\b(?:[^>{]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|=>)*>([^<{]+)</g)) add(m[1]);
  for (const m of s.matchAll(/\? '((?:[^'\\]|\\.)+)' : (?:'((?:[^'\\]|\\.)+)')?/g)) { add(m[1]); add(m[2]); } for (const m of s.matchAll(/\['((?:[^'\\]|\\.)*)', ?'((?:[^'\\]|\\.)*)'/g)) { add(m[1]); add(m[2]); } } return [...out]; };
if (process.argv[1]?.endsWith('words.mjs')) console.log(words().join('\n'));
