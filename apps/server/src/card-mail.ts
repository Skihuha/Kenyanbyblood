import QRCode from 'qrcode';
import type { Row } from './db.js';
import { type Mail, link } from './notify.js';
import { donorCardPdf } from './pdf.js';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** The donor card as an email. Tables and plain colours only, because mail apps ignore most styling. The PDF comes attached. */
export async function cardMail(d: Row, drive: string): Promise<Mail & { subject: string; text: string }> {
  const sw = d.language === 'sw', t = (en: string, k: string) => (sw ? k : en), name = `${esc(d.first_name)} ${esc(d.last_name)}`;
  const qr = await QRCode.toBuffer(d.donor_ref, { margin: 1, width: 240, errorCorrectionLevel: 'M' }), pdf = await donorCardPdf(d), url = link('/me/card');
  const label = 'font-size:12px;line-height:16px;color:#FFE4E2;padding-top:18px', value = 'font-size:22px;line-height:28px;font-weight:800;color:#FFFFFF';
  const html = `<!doctype html><html lang="${sw ? 'sw' : 'en'}"><body style="margin:0;background:#F3F4F6;font-family:'Red Hat Display',Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 8px 20px"><div style="font-size:28px;line-height:34px;font-weight:800;color:#111827">${t(`Asante sana, ${esc(d.first_name)}!`, `Asante sana, ${esc(d.first_name)}!`)}</div>
<div style="font-size:16px;line-height:25px;color:#4B5563;padding-top:8px">${t(`You gave blood at ${esc(drive)}. One donation can help up to three people. You are Mkenya Damu, and this is your card.`, `Umechangia damu katika ${esc(drive)}. Mchango mmoja unaweza kusaidia hadi watu watatu. Wewe ni Mkenya Damu, na hii ni kadi yako.`)}</div></td></tr>
<tr><td style="background:#C21F1B;border-radius:18px 18px 0 0;padding:26px 26px 22px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top">
<div style="font-size:26px;line-height:30px;font-weight:900;letter-spacing:1px;color:#FFFFFF">MKENYA DAMU</div><div style="font-size:12px;line-height:18px;color:#FFE4E2">${t('Blood donor card', 'Kadi ya mchangiaji damu')}</div>
<div style="font-size:24px;line-height:30px;font-weight:800;color:#FFFFFF;padding-top:26px">${name}</div><div style="font-family:Courier,monospace;font-size:15px;font-weight:700;color:#FFFFFF;padding-top:4px">${esc(d.donor_ref)}</div>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:36px"><div style="${label}">${t('Blood type', 'Kundi la damu')}</div><div style="${value}">${esc(d.blood_type ?? t('Not yet known', 'Bado'))}</div></td><td><div style="${label}">${t('Donations', 'Michango')}</div><div style="${value}">${d.donations}</div></td></tr></table>
</td><td width="132" valign="top" align="right"><img src="cid:donor-qr" width="120" height="120" alt="${t('Donor QR code', 'Msimbo wa QR wa mchangiaji')}" style="display:block;background:#fff;border-radius:10px;padding:6px"></td></tr></table></td></tr>
<tr><td style="font-size:0;line-height:0"><div style="height:4px;background:#FFFFFF"></div><div style="height:16px;background:#000000"></div><div style="height:4px;background:#FFFFFF"></div><div style="height:16px;background:#006600;border-radius:0 0 18px 18px"></div></td></tr>
<tr><td align="center" style="padding:28px 8px"><a href="${url}" style="display:inline-block;background:#DC241F;color:#FFFFFF;font-size:16px;font-weight:700;text-decoration:none;border-radius:999px;padding:14px 28px">${t('Open my donor card', 'Fungua kadi yangu')}</a></td></tr>
<tr><td style="font-size:14px;line-height:22px;color:#4B5563;padding:0 8px">${t('Show the code at your next drive. The card is attached so you can print it. Rest today, drink plenty of water, and avoid heavy lifting.', 'Onyesha msimbo huu kwenye kampeni ijayo. Kadi imeambatishwa ili uichapishe. Pumzika leo, kunywa maji mengi, na uepuke kubeba mizigo mizito.')}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: t('Your Mkenya Damu donor card', 'Kadi yako ya Mkenya Damu'), html, text: t(`Asante sana, ${d.first_name}! You gave blood at ${drive}. Your donor card (${d.donor_ref}) is attached. See it here: ${url}`, `Asante sana, ${d.first_name}! Umechangia damu katika ${drive}. Kadi yako (${d.donor_ref}) imeambatishwa. Iangalie hapa: ${url}`),
    attachments: [{ filename: 'Mkenya-Damu-card.pdf', content: pdf.toString('base64'), content_type: 'application/pdf' }, { filename: 'donor-qr.png', content: qr.toString('base64'), content_type: 'image/png', content_id: 'donor-qr' }] };
}
