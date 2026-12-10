import PDFDocument from 'pdfkit';
import * as fontkit from 'fontkit';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const FONT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../fonts');
const REGULAR = join(FONT_DIR, 'NotoSans-Regular.ttf');
const BOLD = join(FONT_DIR, 'NotoSans-Bold.ttf');
const probeFont = fontkit.openSync(REGULAR);

const STATUS = { open: 'Open', in_progress: 'In Progress', done: 'Done', untested: 'Untested', pass: 'Pass', fail: 'Fail' };
const SEV = { low: 'Low', medium: 'Medium', high: 'High' };

/**
 * Bersihkan teks agar aman dicetak dengan Noto Sans (Latin, Latin-extended, Yunani, Cyrillic, Vietnam):
 * karakter kontrol dibuang, \r\n -> \n, tab -> spasi, penyambung emoji dibuang,
 * dan karakter yang tidak punya glyph (CJK, Arab, emoji, dll) diganti "?".
 */
export function sanitize(input) {
  const s = String(input ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ch === '\n') { out += ch; continue; }
    if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) continue; // kontrol (termasuk NUL)
    if (cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0x200b || cp === 0xfeff) continue; // ZWJ, variation selector, zero-width
    out += probeFont.hasGlyphForCodePoint(cp) ? ch : '?';
  }
  return out;
}

/**
 * items: [{...item}], images: Map(itemId -> [{filename, buf, width, height} | {filename, error}])
 * Menulis PDF ke stream. Nomor yang ditampilkan = urutan baris.
 */
export function buildPdf({ project, items, images, type = 'bug' }, stream) {
  const test = type === 'test';
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: sanitize(project.name).slice(0, 200) } });
  doc.registerFont('R', REGULAR);
  doc.registerFont('B', BOLD);
  doc.pipe(stream);
  const W = doc.page.width - 80;
  const pageBottom = () => doc.page.height - doc.page.margins.bottom;

  doc.fontSize(18).font('B').text(sanitize(project.name) || 'Project', { width: W });
  doc.fontSize(9).font('R').fillColor('#666')
    .text(`${test ? 'Test case' : 'QA list'} - ${items.length} item - diekspor ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  if (test) {
    const passed = items.filter((i) => i.status === 'pass').length;
    const approval = project.approved_at ? `Approved oleh ${sanitize(project.po_name)} pada ${project.approved_at} UTC` : 'Belum di-approve PO';
    doc.fontSize(11).font('B').fillColor(project.approved_at ? '#157f3b' : '#a15c00').text(`${passed}/${items.length} Pass - ${approval}`, { width: W });
  }
  doc.fillColor('#000').moveDown();

  const need = (h) => { if (doc.y + h > pageBottom()) doc.addPage(); };

  items.forEach((it, idx) => {
    need(90);
    doc.moveTo(40, doc.y).lineTo(40 + W, doc.y).strokeColor('#ccc').stroke();
    doc.moveDown(0.4);
    doc.fontSize(12).font('B').text(`#${idx + 1}  ${sanitize(it.title) || '(tanpa judul)'}`, { width: W });
    doc.fontSize(9).font('R').fillColor('#444')
      .text(`${sanitize(it.project_name).trim() ? `${test ? 'Modul' : 'Project'}: ${sanitize(it.project_name).trim()}   ` : ''}${test ? 'Hasil' : 'Status'}: ${STATUS[it.status] || it.status}${test ? '' : `   Severity: ${SEV[it.severity] || it.severity}`}`, { width: W });
    doc.fillColor('#000');
    for (const [label, val] of [['Langkah', it.description], ['Expected', it.expected], ['Actual', it.actual]]) {
      const t = sanitize(val);
      if (!t.trim()) continue;
      doc.moveDown(0.3).font('B').fontSize(9).text(`${label}:`);
      doc.font('R').fontSize(10).text(t, { width: W });
    }
    for (const a of images.get(it.id) || []) {
      doc.moveDown(0.4);
      if (a.error) {
        doc.font('R').fontSize(9).fillColor('#888').text(`[${sanitize(a.filename)}: gambar tidak terbaca]`).fillColor('#000');
        continue;
      }
      const scale = Math.min(W / a.width, 360 / a.height, 1);
      const w = a.width * scale, h = a.height * scale;
      need(h + 10);
      doc.image(a.buf, 40, doc.y, { width: w, height: h });
      doc.y += h + 6;
    }
    doc.moveDown(0.8);
  });
  if (!items.length) doc.font('R').fontSize(10).text('Belum ada item.');

  // Footer ditulis di dalam margin bawah: matikan sementara agar tidak memicu halaman baru.
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    const keep = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('R').fontSize(8).fillColor('#888')
      .text(`${sanitize(project.name)} - halaman ${i + 1}/${range.count}`, 40, doc.page.height - 30, { width: W, align: 'center', lineBreak: false });
    doc.page.margins.bottom = keep;
  }
  doc.end();
}
