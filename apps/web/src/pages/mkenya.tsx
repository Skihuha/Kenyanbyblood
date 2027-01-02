import { type ReactNode, useState } from 'react';
import { BASE } from '../lib/base';
import { t } from '../lib/i18n';
import { type Clip, Mkenya, type VIEWS } from '../mkenya';
import { Btn } from '../ui';

const MOVES: [Clip, string][] = [['Idle', 'Stand'], ['Wave', 'Wave'], ['Talking', 'Talk'], ['Pointing', 'Point'], ['Celebrating', 'Celebrate'], ['Thinking', 'Think'], ['Blinking', 'Blink']], SEE: [keyof typeof VIEWS, string][] = [['full', 'All of her'], ['half', 'Closer'], ['face', 'Her face']];
function Choice({ title, children }: { title: string; children: ReactNode }) { return <div role="group" aria-label={t(title)}><h2 className="mb-2 text-base">{t(title)}</h2><div className="flex flex-wrap gap-2">{children}</div></div>; }
/** A page for looking at Mkenya on her own. Nothing links here until KBBF decides where Mkenya Diary lives. Her work as a guide is in src/guide (D35). */
export function MeetMkenya() {
  const [clip, move] = useState<Clip>('Wave'), [once, setOnce] = useState(true), [view, look] = useState<keyof typeof VIEWS>('full');
  return <div className="wrap grid gap-6 py-8 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-12 lg:py-10">
    <div className="grid gap-6"><div><h1 className="text-3xl lg:text-4xl">{t('Meet Mkenya')}</h1><p className="mt-2 max-w-prose text-body">{t('She is the face of Mkenya Diary. Choose what she does and how close you stand.')}</p></div>
      <Choice title="What she does">{MOVES.map(([c, l]) => <Btn key={c} v={clip === c ? 'dark' : 'outlineBlack'} aria-pressed={clip === c} onClick={() => { setOnce(false); move(c); }}>{l}</Btn>)}</Choice>
      <Choice title="How close">{SEE.map(([v, l]) => <Btn key={v} v={view === v ? 'dark' : 'outlineBlack'} aria-pressed={view === v} onClick={() => look(v)}>{l}</Btn>)}</Choice></div>
    <Mkenya base={BASE + '/mkenya'} label={t('Mkenya, a young Kenyan woman in a red KBBF jacket, holding a white card')} animation={clip} loop={!once} onEnd={() => move('Idle')} view={view} className="h-[46vh] min-h-72 w-full lg:h-[min(70vh,640px)] rounded-2xl bg-gray-100 max-lg:order-first" note={<p className="absolute inset-x-0 bottom-0 bg-white/90 p-3 text-center text-md text-ink">{t('This device can only show her picture. Try another browser to see her move.')}</p>} />
  </div>;
}
