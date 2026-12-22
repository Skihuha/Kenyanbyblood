import { type Answer, QUESTIONS, type Question } from '@kbbf/shared';
import { Tiles } from './ui';
import { t } from './lib/i18n';
export type Answers = Partial<Record<Question, Answer>>;
export const ASK: Record<Question, [title: string, text: string]> = {
  recent_illness: ['Recent illness', 'Have you been unwell in the past 2 weeks, for example a fever, cough or stomach upset?'], medication: ['Medicine', 'Are you taking any medicine at the moment?'], surgery: ['Operations', 'Have you had an operation in the past 6 months?'],
  travel: ['Travel', 'Have you recently travelled to an area where illness from mosquito bites is common?'], infection_history: ['Past infections', 'Have you ever been told that you have an infection that can pass through blood?'], tattoo_piercing: ['Tattoo or piercing', 'Have you had a tattoo or a piercing in the past 6 months?'],
};
/** Six topics. A donor may always choose to talk in person instead; a nurse may record that a donor declined. */
export function HealthForm({ value, onChange, staff }: { value: Answers; onChange: (a: Answers) => void; staff?: boolean }) { return <div className="grid gap-5">{QUESTIONS.map((q, i) => <div key={q} className="rounded-xl border border-line bg-white p-4 sm:p-5"><p className="text-sm font-semibold text-red-dark">{i + 1}. {t(ASK[q][0])}</p><p className="mb-3 text-lg font-semibold text-ink">{t(ASK[q][1])}</p><Tiles hideLabel label={ASK[q][1]} value={value[q] ?? null} onChange={(v) => onChange({ ...value, [q]: v })} cols="grid-cols-2 sm:grid-cols-3" options={[{ v: 'no' as Answer, l: 'No' }, { v: 'yes' as Answer, l: 'Yes' }, staff ? { v: 'declined' as Answer, l: 'Declined to answer' } : { v: 'in_person' as Answer, l: 'I prefer to say in person' }]} /></div>)}</div>; }
export const allAnswered = (a: Answers) => QUESTIONS.every((q) => a[q]);
