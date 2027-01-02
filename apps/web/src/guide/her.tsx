import { type ReactNode, useState } from 'react';
import { BASE } from '../lib/base';
import { t } from '../lib/i18n';
import { type Clip, Mkenya } from '../mkenya';
import { Btn, cx } from '../ui';
import { remember, useSay } from './say';
import type { Pose } from './tours';

const file = (n: string) => `${BASE}/mkenya/${n}.webp`;
/** A small moving picture of her, filmed from the 3D model, so that she moves on any device. Still for anyone who asked for less motion. */
export const Her = ({ pose, className }: { pose: Pose; className?: string }) => <picture key={pose} className="contents"><source media="(prefers-reduced-motion: reduce)" srcSet={file(pose + '-still')} /><img src={file(pose)} width="320" height="290" alt="" data-her={pose} className={cx('block shrink-0 object-contain object-bottom', className)} /></picture>;
export const Face = ({ className }: { className?: string }) => <img src={file('face-still')} width="192" height="192" alt="" className={cx('shrink-0 rounded-full bg-tint-red object-cover', className)} />;
/** Sheng or English, wherever she speaks. */
export function Voice() { const { lang } = useSay(); return <div role="group" aria-label={t('How Mkenya speaks')} className="inline-flex rounded-md border border-gray-300 p-0.5 text-sm font-semibold">{([['sheng', 'Sheng'], ['en', 'English']] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={lang === v} onClick={() => remember({ lang: v })} className={cx('min-h-8 rounded-sm px-2.5', lang === v ? 'bg-ink text-white' : 'text-body hover:text-ink')}>{l}</button>)}</div>; }
/** One line from her, in a quiet place. Nothing at all if KBBF has not approved it or she is hidden. */
export function Says({ id, pose, dark, className, children }: { id: string; /** Without one, only her face */ pose?: Pose; /** On a coloured background */ dark?: boolean; className?: string; children?: ReactNode }) {
  const { say, hidden, tag } = useSay(), line = say(id); if (!line || hidden) return null;
  return <div data-says={id} className={cx('flex items-center gap-3 text-left', className)}>{pose ? <Her pose={pose} className="h-24 w-26 shrink-0 self-end" /> : <Face className="size-11" />}<p lang={tag} className={cx('min-w-0 flex-1 text-md', dark ? 'text-white' : 'text-ink')}><span className="sr-only">Mkenya: </span>{line}</p>{children}</div>;
}

const DAY: { id: string; clip: Clip }[] = [{ id: 'how.hi', clip: 'Wave' }, { id: 'how.registration', clip: 'Talking' }, { id: 'how.screening', clip: 'Thinking' }, { id: 'how.donation', clip: 'Pointing' }, { id: 'how.recovery', clip: 'Celebrating' }];
/** The day of giving blood, told by Mkenya in 3D. She is fetched only when somebody presses. */
export function WalkThrough() {
  const { say, hidden, tag } = useSay(), [at, go] = useState(-1), lines = DAY.filter((d) => say(d.id)), now = lines[at]; if (hidden || lines.length < 2) return null;
  if (!now) return <div className="card mb-8 flex flex-wrap items-center gap-4 p-4 sm:p-5"><Face className="size-12" /><p className="min-w-48 flex-1 font-semibold text-ink">{t('See the whole day with Mkenya')}</p><Btn v="dark" onClick={() => go(0)}>Walk me through it</Btn></div>;
  return <section aria-label={t('The day, with Mkenya')} className="card mb-8 grid overflow-hidden sm:grid-cols-[minmax(0,18rem)_1fr]"><Mkenya base={BASE + '/mkenya'} label={t('Mkenya, a young Kenyan woman in a red KBBF jacket, holding a white card')} animation={now.clip} view="half" className="h-64 bg-mist sm:h-80" />
    <div className="flex flex-col justify-between gap-6 p-5 sm:p-7"><div><div className="mb-4 flex items-center justify-between gap-3"><span className="num text-sm font-semibold">{t('{a} of {b}', { a: at + 1, b: lines.length })}</span><Voice /></div><p aria-live="polite" lang={tag} className="text-xl leading-snug text-ink">{say(now.id)}</p></div><div className="flex flex-wrap justify-between gap-2"><Btn v="outlineBlack" onClick={() => go(at - 1)}>{at ? 'Back' : 'Close'}</Btn>{at < lines.length - 1 ? <Btn arrow onClick={() => go(at + 1)}>Next</Btn> : <Btn v="dark" onClick={() => go(-1)}>Done</Btn>}</div></div></section>;
}
