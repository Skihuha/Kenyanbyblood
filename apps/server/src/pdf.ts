import PDF from 'pdfkit';
import QRCode from 'qrcode';
import type { Row } from './db.js';
import { niceDate } from './notify.js';

const LOGO = new URL('../../web/public/img/logo.png', import.meta.url).pathname;
const RED = '#DC241F', GREEN = '#006600', INK = '#111827', GREY = '#4B5563';
const STATUS: Record<string, [string, string]> = { ON_ITS_WAY: ['On its way', 'Njiani'], IN_THE_LAB: ['In the lab', 'Maabara'], CLEARED_AND_IN_USE: ['Cleared and in use', 'Imeidhinishwa na inatumika'], UNABLE_TO_BE_PROCESSED: ['Unable to be processed', 'Haikuweza kushughulikiwa'] };
function make(opts: PDFKit.PDFDocumentOptions, draw: (d: PDFKit.PDFDocument) => void) {
  return new Promise<Buffer>((res) => { const d = new PDF({ margin: 48, ...opts, info: { Title: 'Kenyan By Blood Foundation', Author: 'Kenyan By Blood Foundation' } }); const b: Buffer[] = []; d.on('data', (x) => b.push(x)); d.on('end', () => res(Buffer.concat(b))); draw(d); d.end(); });
}
const flag = (d: PDFKit.PDFDocument, x: number, y: number, w: number) => { ['#000000', RED, GREEN].forEach((c, i) => d.rect(x + (w / 3) * i, y, w / 3, 5).fill(c)); };
export async function donorCardPdf(p: Row) {
  const sw = p.language === 'sw', qr = await QRCode.toBuffer(p.donor_ref, { margin: 0, width: 400, errorCorrectionLevel: 'M' });
  return make({ size: 'A4' }, (d) => {
    const x = 98, y = 90, w = 400, h = 240;
    d.roundedRect(x, y, w, h, 14).fillAndStroke('#fff', '#E5E7EB'); d.save().roundedRect(x, y, w, h, 14).clip(); flag(d, x, y, w); d.rect(x, y + h - 34, w, 34).fill(RED); d.restore();
    d.image(LOGO, x + 20, y + 20, { height: 56 }); d.image(qr, x + w - 124, y + 24, { width: 104 });
    d.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(`${p.first_name} ${p.last_name}`, x + 20, y + 92, { width: 240, height: 48, ellipsis: true });
    d.font('Courier-Bold').fontSize(14).fillColor(GREY).text(p.donor_ref, x + 20, y + 142);
    d.font('Helvetica').fontSize(9).text(sw ? 'Kundi la damu' : 'Blood type', x + 20, y + 168); d.font('Helvetica-Bold').fontSize(16).fillColor(RED).text(p.blood_type ? p.blood_type : sw ? 'Bado' : 'Not yet known', x + 20, y + 180);
    d.font('Helvetica').fontSize(9).fillColor(GREY).text(sw ? 'Michango' : 'Donations', x + 160, y + 168); d.font('Helvetica-Bold').fontSize(16).fillColor(GREEN).text(String(p.donations), x + 160, y + 180);
    d.fillColor('#fff').fontSize(11).text(sw ? 'Mimi ni Mkenya kwa damu' : 'I am Kenyan by blood', x + 20, y + h - 23);
    d.fillColor(GREY).font('Helvetica').fontSize(10).text(sw ? 'Kata kadi hii na uibebe pamoja na kitambulisho chako unapokuja kuchangia.' : 'Cut out this card and bring it with your ID when you come to donate.', x, y + h + 18, { width: w });
  });
}
export const historyPdf = (p: Row, rows: Row[]) => make({ size: 'A4' }, (d) => {
  const sw = p.language === 'sw'; d.image(LOGO, 48, 40, { height: 56 }); flag(d, 48, 108, 499);
  d.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(sw ? 'Rekodi ya michango ya damu' : 'Blood donation record', 48, 130); d.font('Helvetica').fontSize(11).fillColor(GREY).text(`${p.first_name} ${p.last_name}  ·  ${p.donor_ref}  ·  ${rows.length}`, { lineGap: 4 }); d.moveDown();
  for (const r of rows) { if (d.y > 740) d.addPage(); const y = d.y; d.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(niceDate(r.donated_on, p.language), 48, y, { width: 120 }); d.font('Helvetica').text(`${r.event_name}, ${r.venue_name}`, 170, y, { width: 220 }); const e = d.y; d.fillColor(GREY).text(`${r.volume_ml} ml\n${STATUS[r.donor_status]![sw ? 1 : 0]}`, 400, y, { width: 147 }); d.y = Math.max(e, d.y) + 8; d.moveTo(48, d.y).lineTo(547, d.y).strokeColor('#E5E7EB').stroke(); d.y += 8; }
  if (!rows.length) d.text(sw ? 'Bado hujachangia.' : 'No donations yet.');
});
export const certificatePdf = (p: Row, r: Row) => make({ size: 'A4', layout: 'landscape', margin: 0 }, (d) => {
  const sw = p.language === 'sw', W = d.page.width, H = d.page.height; d.rect(0, 0, W, H).fill('#fff'); d.lineWidth(10).rect(20, 20, W - 40, H - 40).stroke(RED); d.lineWidth(3).rect(32, 32, W - 64, H - 64).stroke(GREEN);
  d.image(LOGO, W / 2 - 60, 62, { width: 120 }); const t = (s: string, y: number, z: number, c = INK, f = 'Helvetica') => d.font(f).fontSize(z).fillColor(c).text(s, 60, y, { width: W - 120, align: 'center' });
  t(sw ? 'Cheti cha Shukrani' : 'Certificate of Appreciation', 188, 34, RED, 'Helvetica-Bold'); t(sw ? 'kinatolewa kwa' : 'presented to', 242, 14, GREY); t(`${p.first_name} ${p.last_name}`, 272, 32, INK, 'Helvetica-Bold');
  t(sw ? 'kwa kuchangia damu kwa hiari katika' : 'for giving blood voluntarily at', 326, 14, GREY); t(`${r.event_name}, ${r.venue_name}`, 352, 18, INK, 'Helvetica-Bold'); t(niceDate(r.donated_on, p.language), 384, 14, GREY); t(sw ? 'Asante kwa kuwa Mkenya kwa damu.' : 'Thank you for being Kenyan by blood.', 436, 16, GREEN, 'Helvetica-Bold'); flag(d, W / 2 - 120, 480, 240);
});
export function reportPdf(title: string, sub: string, sections: { name: string; head: string[]; rows: (string | number)[][] }[]) {
  return make({ size: 'A4', bufferPages: true }, (d) => {
    d.image(LOGO, 48, 36, { height: 52 }); flag(d, 48, 100, 499); d.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(title, 48, 120); d.font('Helvetica').fontSize(10).fillColor(GREY).text(sub); d.moveDown();
    for (const s of sections) {
      if (d.y > 680) d.addPage(); d.font('Helvetica-Bold').fontSize(13).fillColor(RED).text(s.name, 48, d.y + 6); d.moveDown(0.4); const w = 499 / s.head.length;
      const line = (cells: (string | number)[], bold: boolean) => { if (d.y > 760) d.addPage(); const y = d.y; let m = y; cells.forEach((c, i) => { d.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(bold ? GREY : INK).text(String(c), 48 + w * i, y, { width: w - 6 }); m = Math.max(m, d.y); }); d.y = m + 4; d.moveTo(48, d.y).lineTo(547, d.y).lineWidth(0.5).strokeColor('#E5E7EB').stroke(); d.y += 4; };
      line(s.head, true); s.rows.length ? s.rows.forEach((r) => line(r, false)) : d.font('Helvetica').fontSize(9).fillColor(GREY).text('Nothing recorded in this period.', 48);
    }
    const n = d.bufferedPageRange().count; for (let i = 0; i < n; i++) { d.switchToPage(i); d.page.margins.bottom = 0; d.fontSize(8).fillColor(GREY).text(`Kenyan By Blood Foundation · totals only, no personal data · page ${i + 1} of ${n}`, 48, 812, { width: 499, align: 'center', lineBreak: false }); }
  });
}
