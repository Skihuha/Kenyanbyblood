import type { Role } from '@kbbf/shared';
import { env } from './env.js';
import { type Row, type Tx, elevated, publish } from './db.js';

export const niceDate = (d: string, lang = 'en') => new Intl.DateTimeFormat(lang === 'sw' ? 'sw-KE' : 'en-KE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
export const link = (p: string) => env.publicUrl + p;

type To = { role: Role; centre_id?: string } | { user_id: string };
/** In-app message to staff, and to phones too when `sms` is set. Written in the same transaction as the event that caused it. */
export async function tellStaff(tx: Tx, to: To[], key: string, dedupe: string, text: string, path: string, sms = false) {
  await elevated(tx, async () => {
    const seen = new Set<string>();
    for (const t of to) {
      const users = 'user_id' in t ? await tx`select user_id, phone_number from bms.users where user_id=${t.user_id} and is_active`
        : await tx`select user_id, phone_number from bms.users where role=${t.role} and is_active and (${t.centre_id ?? null}::uuid is null or centre_id=${t.centre_id ?? null})`;
      for (const u of users) {
        if (seen.has(u.user_id)) continue; seen.add(u.user_id);
        await tx`insert into bms.notifications(dedupe_key,recipient_user_id,channel,template_key,params,link,status,sent_at)
          values (${`${dedupe}:${u.user_id}:app`},${u.user_id},'IN_APP',${key},${tx.json({ text })},${path},'SENT',now()) on conflict do nothing`;
        if (sms && u.phone_number) await tx`insert into bms.notifications(dedupe_key,recipient_user_id,channel,template_key,params)
          values (${`${dedupe}:${u.user_id}:sms`},${u.user_id},'SMS',${key},${tx.json({ text: 'KBBF: ' + text })}) on conflict do nothing`;
      }
    }
    await publish(tx, 'alerts');
  });
}
export const tellAdmin = (tx: Tx, key: string, dedupe: string, text: string, path: string, sms = false) => tellStaff(tx, [{ role: 'KBBF_ADMIN' }], key, dedupe, text, path, sms);

/** Messages to a donor always use an approved template. With no active template the message is held and admin is told. */
export async function tellDonor(tx: Tx, donorId: string, key: string, dedupe: string, params: Row, path: string) {
  await elevated(tx, async () => {
    const [d] = await tx`select first_name, language, email, user_id from bms.donors where donor_id=${donorId}`; if (!d) return;
    const p = { first_name: d.first_name, ...params };
    const t = await templateFor(tx, key, d.language), text = t ? render(t, { ...p, link: link(path) }) : '';
    for (const ch of ['SMS', ...(d.email ? ['EMAIL'] : []), ...(d.user_id ? ['IN_APP'] : [])]) {
      const st = !t ? 'HELD' : ch === 'IN_APP' ? 'SENT' : 'QUEUED';
      if (!t && ch !== 'SMS') continue;
      await tx`insert into bms.notifications(dedupe_key,recipient_donor_id,channel,template_key,params,link,status,sent_at)
        values (${`${dedupe}:${ch}`},${donorId},${ch},${key},${tx.json(ch === 'IN_APP' ? { text } : p)},${path},${st},${ch === 'IN_APP' ? tx`now()` : null}) on conflict do nothing`;
    }
  });
  await elevated(tx, async () => {
    const [held] = await tx`select 1 from bms.notifications where dedupe_key=${dedupe + ':SMS'} and status='HELD'`;
    if (held) await tx`insert into bms.notifications(dedupe_key,recipient_user_id,channel,template_key,params,link,status,sent_at)
      select ${dedupe + ':held:'}||user_id, user_id,'IN_APP','admin.message_held',${tx.json({ text: 'A donor message is waiting for approved wording.' })},'/admin/messages','SENT',now()
      from bms.users where role='KBBF_ADMIN' and is_active on conflict do nothing`;
  });
}
/** The same, from inside a donor's own session, which may only reach its own door. */
export async function tellMe(tx: Tx, me: Row, key: string, dedupe: string, params: Row, path: string) {
  const p = { first_name: me.first_name, ...params };
  const [t] = await tx`select body from donor_api.templates where template_key=${key} order by (language=${me.language}) desc, version desc limit 1`;
  for (const ch of ['SMS', ...(me.email ? ['EMAIL'] : []), 'IN_APP']) await tx`select donor_api.queue_message(${`${dedupe}:${ch}`},${ch},${key},${tx.json(ch === 'IN_APP' ? { text: render(t?.body ?? '', { ...p, link: link(path) }) } : p)},${path})`;
}

export const render = (body: string, p: Row) => body.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ''));
export async function templateFor(tx: Tx, key: string, lang: string) {
  const [t] = await tx`select body from bms.notification_templates where template_key=${key} and is_active order by (language=${lang}) desc, version desc limit 1`;
  return t?.body as string | undefined;
}

export async function sendSms(to: string, body: string): Promise<string> {
  if (env.smsProvider === 'capture') return 'captured';
  const r = await fetch('https://api.africastalking.com/version1/messaging', { method: 'POST', signal: AbortSignal.timeout(15_000),
    headers: { apiKey: env.atKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: env.atUser, to, message: body, ...(env.atSender ? { from: env.atSender } : {}) }) });
  const j: any = await r.json().catch(() => null), rec = j?.SMSMessageData?.Recipients?.[0];
  if (!r.ok || !rec || rec.statusCode >= 400) throw new Error(`sms provider: ${r.status} ${rec?.status ?? ''}`.slice(0, 200));
  return rec.messageId;
}
/** Addresses ending .test are invented: no inbox exists, so nothing is sent to them. */
export const invented = (email: string) => /\.test$/i.test(email);
export interface Mail { html?: string; attachments?: { filename: string; content: string; content_id?: string; content_type?: string }[] }
export async function sendEmail(to: string, subject: string, body: string, extra: Mail = {}): Promise<string> {
  if (env.emailProvider === 'capture' || invented(to)) return 'captured';
  const esc = body.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/(https?:\/\/\S+)/g, '<a href="$1" style="color:#DC241F">$1</a>');
  const html = `<div style="font-family:'Red Hat Display',Arial,sans-serif;max-width:560px;margin:auto"><div style="background:#000;color:#fff;padding:16px 24px;font-weight:700;border-bottom:3px solid #006600">iam<span style="color:#F87171">K</span>enyan<span style="color:#F87171">B</span>y<span style="color:#4ADE80">B</span>lood</div><p style="padding:24px;font-size:16px;line-height:1.6;color:#111827">${esc}</p></div>`;
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${env.resendKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.emailFrom, to, subject, html: extra.html ?? html, text: body, ...(extra.attachments ? { attachments: extra.attachments } : {}) }) });
  const j: any = await r.json().catch(() => null); if (!r.ok) throw new Error(`email provider: ${r.status} ${/^[a-z_]{1,60}$/.test(j?.name) ? j.name : ''}`.trim()); return j?.id;
}
