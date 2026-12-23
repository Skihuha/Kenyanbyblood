import { Phone } from 'lucide-react';
import { type Any, save } from '../lib/api';
import { hhmm } from '../lib/format';
import { t } from '../lib/i18n';
import { Banner, OutBtn } from '../ui';
import { Journey } from '../visuals';
import { useConfig } from '../me';
/** Pieces used by the public pages and the donor pages, kept apart so a visitor does not download the donor screens. */
export function DonationState({ d }: { d: Any }) { const c = useConfig().data; return d.donor_status === 'UNABLE_TO_BE_PROCESSED' ? <Banner title="Unable to be processed">{t('Thank you for giving. This unit could not be used. For a confidential talk, call us.')}<div className="mt-2">{c && <OutBtn icon={Phone} href={`tel:${c.health_line.replace(/\s/g, '')}`}>{c.health_line}</OutBtn>}</div></Banner> : <Journey status={d.donor_status} />; }
export const ics = (e: Any, at?: string | null, end?: string | null) => { const f = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, ''), a = at ? new Date(at) : new Date(`${e.event_date}T${hhmm(e.start_time)}:00+03:00`), b = end ? new Date(end) : new Date(`${e.event_date}T${hhmm(e.end_time)}:00+03:00`), x = (s: string) => String(s ?? '').replace(/([,;\\])/g, '\\$1'); save(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KBBF//EN', 'BEGIN:VEVENT', `UID:${e.event_id}@kbbf`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(a)}`, `DTEND:${f(b)}`, `SUMMARY:${x(e.event_name)}`, `LOCATION:${x(e.venue_name + ', ' + (e.venue_address ?? e.county))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar' }), 'blood-drive.ics'); };
