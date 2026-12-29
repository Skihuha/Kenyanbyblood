import { Check } from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import { Head, cx } from './ui';
import { t } from './lib/i18n';
/** The one layout for every form that a donor or a visitor fills in. One card, titled parts with thin lines between them, and the buttons always in the same place: back on the left, the next step on the right. */
export function Part({ title, sub, children, one }: { title?: string; sub?: string; children: ReactNode; /** One field to a line */ one?: boolean }) {
  return <section className="border-b border-line py-6 first:pt-0 last:border-b-0 last:pb-0">{title && <div className="mb-4"><h3 className="text-lg font-semibold">{t(title)}</h3>{sub && <p className="text-md">{t(sub)}</p>}</div>}<div className={cx('grid gap-x-5 gap-y-4', !one && 'sm:grid-cols-2')}>{children}</div></section>;
}
export const Foot = ({ back, children }: { back?: ReactNode; children?: ReactNode }) => <div className="flex flex-wrap-reverse items-start justify-between gap-3 rounded-b-lg border-t border-line bg-mist px-5 py-4 max-sm:*:w-full sm:px-7">{back ?? <span className="max-sm:hidden" />}{children}</div>;
export function FormCard({ children, foot, onSubmit, title, note }: { children: ReactNode; foot?: ReactNode; onSubmit?: () => void; title?: string; note?: ReactNode }) {
  const inner = <>{title && <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line px-5 py-4 sm:px-7"><h2 className="text-xl">{t(title)}</h2>{note && <span className="text-md">{note}</span>}</div>}<div className="p-5 sm:p-7">{children}</div>{foot}</>;
  return onSubmit ? <form noValidate className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{inner}</form> : <div className="card">{inner}</div>;
}
/** A form in steps. On a computer the steps stand on the left; on a phone they are a line at the top. */
export function Wizard({ title, sub, back, steps, at, top, children }: { title: string; sub?: string; back?: string; steps: readonly string[]; at: number; top?: ReactNode; children: ReactNode }) {
  return <div className="wrap grid max-w-[1040px] gap-x-12 py-8 lg:grid-cols-[250px_minmax(0,1fr)] lg:py-12"><div><Head title={title} sub={sub} back={back} small />
    <div className="mb-5 flex gap-1.5 lg:hidden" role="progressbar" aria-label={t('Progress')} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at}>{steps.map((s, i) => <i key={s} className={cx('h-1.5 flex-1 rounded-full', i < at ? 'bg-red' : 'bg-line')} />)}</div>
    <ol className="sticky top-24 max-lg:hidden">{steps.map((s, i) => { const done = i + 1 < at, now = i + 1 === at; return <li key={s} aria-current={now ? 'step' : undefined} className="relative flex gap-3 pb-6 last:pb-0">{i < steps.length - 1 && <i aria-hidden className={cx('absolute top-7 bottom-0 left-[13px] w-px', done ? 'bg-green' : 'bg-line')} />}<span className={cx('num z-10 grid size-7 shrink-0 place-items-center rounded-full border text-sm font-semibold', done ? 'border-green bg-green text-white' : now ? 'border-red bg-red text-white' : 'border-gray-300 bg-white text-body')}>{done ? <Check size={15} aria-label={t('Done')} /> : i + 1}</span><span className={cx('pt-0.5 text-md', now ? 'font-semibold text-ink' : 'text-body')}>{t(s)}</span></li>; })}</ol></div>
    <div className="min-w-0">{top}{children}</div></div>;
}
export const stepOf = (a: number, n: number) => t('Step {a} of {n}', { a, n });
