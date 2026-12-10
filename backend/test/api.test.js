import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { buildApp, parseTrustProxy } from '../src/server.js';
import { sanitize } from '../src/pdf.js';

// PNG 1x1 valid
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let app, dir, token;
const call = (method, url, payload, headers) => app.inject({ method, url, payload, headers });

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pandora-test-'));
  app = await buildApp({ dataDir: dir, staticDir: join(dir, 'nodist') });
  await app.ready();
});
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

function multipartBody(filename, mime, buf) {
  const b = '----pandoratest';
  const head = Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${b}--\r\n`);
  return { payload: Buffer.concat([head, buf, tail]), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}

test('healthz', async () => {
  const r = await call('GET', '/healthz');
  assert.equal(r.statusCode, 200);
});

test('buat project: nama wajib, token panjang', async () => {
  assert.equal((await call('POST', '/api/projects', { name: '  ' })).statusCode, 400);
  const r = await call('POST', '/api/projects', { name: 'Demo' });
  assert.equal(r.statusCode, 201);
  const j = r.json();
  assert.equal(j.name, 'Demo');
  assert.ok(j.token.length >= 22);
  token = j.token;
});

test('token salah -> 404, tidak ada daftar project', async () => {
  assert.equal((await call('GET', '/api/p/salahsalahsalah')).statusCode, 404);
  assert.equal((await call('GET', '/api/p/salah/items/1/attachments')).statusCode, 404);
  assert.equal((await call('GET', '/api/projects')).statusCode, 404);
  assert.equal((await call('GET', '/api/p/salah/export.pdf')).statusCode, 404);
  assert.equal((await call('POST', '/api/p/salah/items', {})).statusCode, 404);
});

test('CRUD item + validasi + reorder', async () => {
  let r = await call('POST', `/api/p/${token}/items`, { title: 'Login gagal', description: 'langkah', expected: 'masuk', actual: 'error' });
  assert.equal(r.statusCode, 201);
  const a = r.json();
  assert.equal(a.no, 1); assert.equal(a.status, 'open'); assert.equal(a.severity, 'medium'); assert.deepEqual(a.attachments, []);
  const b = (await call('POST', `/api/p/${token}/items`, { title: 'Dua' })).json();
  assert.equal(b.no, 2);

  r = await call('PATCH', `/api/p/${token}/items/${a.id}`, { status: 'done', severity: 'high', title: 'Baru' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().status, 'done'); assert.equal(r.json().title, 'Baru');
  assert.equal((await call('PATCH', `/api/p/${token}/items/${a.id}`, { status: 'x' })).statusCode, 400);
  assert.equal((await call('PATCH', `/api/p/${token}/items/9999`, { title: 'x' })).statusCode, 404);

  assert.equal((await call('POST', `/api/p/${token}/items/reorder`, { ids: [b.id, a.id] })).statusCode, 200);
  const snap = (await call('GET', `/api/p/${token}`)).json();
  assert.deepEqual(snap.items.map((i) => i.id), [b.id, a.id]);
  assert.equal(snap.project.name, 'Demo');

  assert.equal((await call('DELETE', `/api/p/${token}/items/${b.id}`)).statusCode, 200);
  assert.equal((await call('GET', `/api/p/${token}`)).json().items.length, 1);
});

test('upload png (multipart & base64), file bisa diambil, tolak non-gambar, hapus lampiran', async () => {
  const item = (await call('POST', `/api/p/${token}/items`, { title: 'Img' })).json();
  const m = multipartBody('shot.png', 'image/png', PNG);
  let r = await call('POST', `/api/p/${token}/items/${item.id}/attachments`, m.payload, m.headers);
  assert.equal(r.statusCode, 201, r.body);
  const att1 = r.json();
  assert.equal(att1.mime, 'image/png');

  r = await call('POST', `/api/p/${token}/items/${item.id}/attachments`, { filename: 'b.png', data: PNG.toString('base64') });
  assert.equal(r.statusCode, 201, r.body);
  const att2 = r.json();

  r = await call('GET', `/api/p/${token}/files/${att1.id}`);
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['content-type'], 'image/png');
  assert.ok(r.rawPayload.equals(PNG));

  // bukan gambar, walau ekstensi/mime palsu
  const bad = multipartBody('evil.png', 'image/png', Buffer.from('<html>halo</html>'));
  r = await call('POST', `/api/p/${token}/items/${item.id}/attachments`, bad.payload, bad.headers);
  assert.equal(r.statusCode, 415);
  assert.match(r.json().error, /bukan gambar/);
  r = await call('POST', `/api/p/${token}/items/${item.id}/attachments`, { data: Buffer.from('teks').toString('base64') });
  assert.equal(r.statusCode, 415);

  // > 10 MB
  const big = multipartBody('big.png', 'image/png', Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024 + 10)]));
  r = await call('POST', `/api/p/${token}/items/${item.id}/attachments`, big.payload, big.headers);
  assert.equal(r.statusCode, 413);
  assert.match(r.json().error, /10 MB/);

  // snapshot memuat lampiran
  const snap = (await call('GET', `/api/p/${token}`)).json();
  assert.equal(snap.items.find((i) => i.id === item.id).attachments.length, 2);

  // hapus satu lampiran
  assert.equal((await call('DELETE', `/api/p/${token}/attachments/${att2.id}`)).statusCode, 200);
  assert.equal((await call('GET', `/api/p/${token}/files/${att2.id}`)).statusCode, 404);
  // token lain tidak boleh mengakses file project ini
  const other = (await call('POST', '/api/projects', { name: 'Lain' })).json();
  assert.equal((await call('GET', `/api/p/${other.token}/files/${att1.id}`)).statusCode, 404);
});

test('hapus item menghapus file dari disk', async () => {
  const item = (await call('POST', `/api/p/${token}/items`, { title: 'Hapus' })).json();
  const r = await call('POST', `/api/p/${token}/items/${item.id}/attachments`, { data: PNG.toString('base64') });
  assert.equal(r.statusCode, 201);
  const snap = (await call('GET', `/api/p/${token}`)).json();
  const pid = snap.project.id;
  const folder = join(dir, 'uploads', String(pid));
  const before = readdirSync(folder).length;
  assert.ok(before >= 1);
  assert.equal((await call('DELETE', `/api/p/${token}/items/${item.id}`)).statusCode, 200);
  assert.equal(readdirSync(folder).length, before - 2); // asli + thumbnail
});

test('export PDF valid, memuat gambar', async () => {
  const r = await call('GET', `/api/p/${token}/export.pdf`);
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['content-type'], 'application/pdf');
  const buf = r.rawPayload;
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(buf.subarray(-10).toString().includes('%%EOF'));
  assert.ok(buf.includes('/Subtype /Image') || buf.toString('latin1').includes('/Image'));
});

test('hapus project menghapus folder upload', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Tmp' })).json();
  const it = (await call('POST', `/api/p/${p.token}/items`, { title: 'x' })).json();
  await call('POST', `/api/p/${p.token}/items/${it.id}/attachments`, { data: PNG.toString('base64') });
  assert.ok(existsSync(join(dir, 'uploads', String(p.id))));
  assert.equal((await call('DELETE', `/api/p/${p.token}`)).statusCode, 200);
  assert.ok(!existsSync(join(dir, 'uploads', String(p.id))));
  assert.equal((await call('GET', `/api/p/${p.token}`)).statusCode, 404);
});

// ---------- B1: rate limit ----------
test('B1: rate limit global aktif (429 + header), dan 20/menit untuk buat project', async () => {
  const d = mkdtempSync(join(tmpdir(), 'pandora-rl-'));
  const a = await buildApp({ dataDir: d, staticDir: join(d, 'x'), rateLimitMax: 30, createProjectMax: 5 });
  try {
    const p = (await a.inject({ method: 'POST', url: '/api/projects', payload: { name: 'RL' } })).json();
    // buat project: 5 diizinkan (1 sudah dipakai), sisanya 429
    const codes = [];
    for (let i = 0; i < 8; i++) codes.push((await a.inject({ method: 'POST', url: '/api/projects', payload: { name: 'x' + i } })).statusCode);
    assert.deepEqual(codes.slice(0, 4), [201, 201, 201, 201]);
    assert.ok(codes.slice(4).every((c) => c === 429), codes.join());
    // global: GET snapshot berulang
    const r1 = await a.inject({ method: 'GET', url: `/api/p/${p.token}` });
    assert.ok(r1.headers['x-ratelimit-limit'], 'header x-ratelimit harus ada');
    let got429 = null;
    for (let i = 0; i < 60 && !got429; i++) {
      const r = await a.inject({ method: 'GET', url: `/api/p/${p.token}` });
      if (r.statusCode === 429) got429 = r;
    }
    assert.ok(got429, 'harus ada 429 setelah melewati batas global');
    assert.match(got429.json().error, /Terlalu banyak/);
  } finally { await a.close(); rmSync(d, { recursive: true, force: true }); }
});

test('B1: X-Forwarded-For tidak bisa dipalsukan saat TRUST_PROXY mati; header tunnel dipakai bila diatur', async () => {
  const mk = async (opts) => {
    const d = mkdtempSync(join(tmpdir(), 'pandora-rl-'));
    const a = await buildApp({ dataDir: d, staticDir: join(d, 'x'), rateLimitMax: 5, createProjectMax: 100, ...opts });
    return { a, clean: async () => { await a.close(); rmSync(d, { recursive: true, force: true }); } };
  };
  // default: XFF diabaikan -> semua dihitung sebagai satu IP -> tetap kena 429
  let { a, clean } = await mk({});
  let n429 = 0;
  for (let i = 0; i < 12; i++) {
    const r = await a.inject({ method: 'GET', url: '/healthz', headers: { 'x-forwarded-for': `10.0.0.${i}` } });
    if (r.statusCode === 429) n429++;
  }
  assert.ok(n429 > 0, 'XFF palsu tidak boleh menghindari rate limit');
  await clean();
  // dengan RATE_LIMIT_IP_HEADER: klien berbeda (header berbeda) punya jatah sendiri-sendiri
  ({ a, clean } = await mk({ rateLimitIpHeader: 'cf-connecting-ip' }));
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await a.inject({ method: 'GET', url: '/healthz', headers: { 'cf-connecting-ip': `1.1.1.${i % 2}` } })).statusCode);
  assert.ok(codes.includes(429) && codes.includes(200));
  assert.equal((await a.inject({ method: 'GET', url: '/healthz', headers: { 'cf-connecting-ip': '9.9.9.9' } })).statusCode, 200);
  await clean();
  assert.equal(parseTrustProxy(undefined), false);
  assert.equal(parseTrustProxy('false'), false);
  assert.equal(parseTrustProxy('1'), 1);
  assert.equal(parseTrustProxy('true'), true);
  assert.equal(parseTrustProxy('127.0.0.1'), '127.0.0.1');
});

// ---------- B3 / B4 / B5: PDF & thumbnail ----------
const pageCount = (buf) => (buf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;

test('B3: PDF satu item pendek = tepat 1 halaman; PDF kosong = 1 halaman', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Satu halaman' })).json();
  assert.equal(pageCount((await call('GET', `/api/p/${p.token}/export.pdf`)).rawPayload), 1);
  await call('POST', `/api/p/${p.token}/items`, { title: 'Pendek', description: 'a', expected: 'b', actual: 'c' });
  const r = await call('GET', `/api/p/${p.token}/export.pdf`);
  assert.equal(pageCount(r.rawPayload), 1);
});

test('B3: jumlah halaman PDF sesuai isi (tanpa halaman kosong tambahan)', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Banyak' })).json();
  for (let i = 0; i < 3; i++) {
    const it = (await call('POST', `/api/p/${p.token}/items`, { title: 'Item ' + i })).json();
    const big = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#468' } }).png().toBuffer();
    await call('POST', `/api/p/${p.token}/items/${it.id}/attachments`, { data: big.toString('base64') });
  }
  const n = pageCount((await call('GET', `/api/p/${p.token}/export.pdf`)).rawPayload);
  // 3 item dengan gambar setinggi 360pt: 2 per halaman -> 2 halaman (bukan 4 / 5)
  assert.ok(n >= 2 && n <= 3, `halaman: ${n}`);
});

test('B4: sanitize teks PDF (kontrol dibuang, non-Latin jadi ?, aksen Latin tetap)', () => {
  assert.equal(sanitize('a\r\nb\x00c'), 'a\nbc');
  assert.equal(sanitize('ü é ñ — “x”'), 'ü é ñ — “x”');
  assert.equal(sanitize('日本'), '??');
  assert.equal(sanitize('ok 😀✅'), 'ok ??');
  assert.equal(sanitize('x\u200dy\ufe0f'), 'xy');
});

test('B4: PDF dengan emoji/CJK/\\r/NUL tetap valid', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Uni 日本 😀' })).json();
  await call('POST', `/api/p/${p.token}/items`, { title: '日本語 😀 العربية ✅', description: 'a\r\nb\u0000c ü' });
  const r = await call('GET', `/api/p/${p.token}/export.pdf`);
  assert.equal(r.statusCode, 200);
  assert.equal(r.rawPayload.subarray(0, 5).toString(), '%PDF-');
  assert.equal(pageCount(r.rawPayload), 1);
});

test('B5: thumbnail <= 400 px lebar & jauh lebih kecil dari asli; gambar asli tetap utuh', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Thumb' })).json();
  const it = (await call('POST', `/api/p/${p.token}/items`, { title: 'Besar' })).json();
  const noise = Buffer.alloc(3000 * 2000 * 3); for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24;
  const orig = await sharp(noise, { raw: { width: 3000, height: 2000, channels: 3 } }).png({ compressionLevel: 1 }).toBuffer();
  const up = await call('POST', `/api/p/${p.token}/items/${it.id}/attachments`, { filename: 'big.png', data: orig.toString('base64') });
  assert.equal(up.statusCode, 201, up.body);
  const att = up.json();
  const t = await call('GET', `/api/p/${p.token}/files/${att.id}/thumb`);
  assert.equal(t.statusCode, 200);
  assert.equal(t.headers['content-type'], 'image/webp');
  const m = await sharp(t.rawPayload).metadata();
  assert.equal(m.width, 400); assert.equal(m.format, 'webp');
  assert.ok(t.rawPayload.length < orig.length / 10, `thumb ${t.rawPayload.length} vs asli ${orig.length}`);
  const full = await call('GET', `/api/p/${p.token}/files/${att.id}`);
  assert.ok(full.rawPayload.equals(orig));
  // PDF memakai gambar yang dikecilkan (sisi panjang 1600 px, JPEG), bukan PNG asli
  const pdf = (await call('GET', `/api/p/${p.token}/export.pdf`)).rawPayload;
  assert.ok(pdf.length < orig.length / 2, `pdf ${pdf.length} vs asli ${orig.length}`);
  assert.ok(pdf.toString('latin1').includes('/DCTDecode'));
  // thumbnail ikut terhapus bersama lampiran; token lain 404
  const other = (await call('POST', '/api/projects', { name: 'Lain2' })).json();
  assert.equal((await call('GET', `/api/p/${other.token}/files/${att.id}/thumb`)).statusCode, 404);
  const folder = join(dir, 'uploads', String((await call('GET', `/api/p/${p.token}`)).json().project.id));
  assert.equal(readdirSync(folder).length, 2);
  await call('DELETE', `/api/p/${p.token}/attachments/${att.id}`);
  assert.equal(readdirSync(folder).length, 0);
});

test('B5: gambar yang headernya valid tapi isinya rusak ditolak 415', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Rusak' })).json();
  const it = (await call('POST', `/api/p/${p.token}/items`, { title: 'x' })).json();
  const corrupt = Buffer.concat([PNG.subarray(0, 40), Buffer.from('rusakrusakrusak')]);
  const r = await call('POST', `/api/p/${p.token}/items/${it.id}/attachments`, { data: corrupt.toString('base64') });
  assert.equal(r.statusCode, 415);
  assert.match(r.json().error, /rusak/);
});

test('B9: nomor (no) selalu berurutan 1..N setelah reorder dan hapus', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Nomor' })).json();
  const ids = [];
  for (const t of ['a', 'b', 'c']) ids.push((await call('POST', `/api/p/${p.token}/items`, { title: t })).json().id);
  await call('POST', `/api/p/${p.token}/items/reorder`, { ids: [ids[2], ids[0], ids[1]] });
  let items = (await call('GET', `/api/p/${p.token}`)).json().items;
  assert.deepEqual(items.map((i) => [i.title, i.no]), [['c', 1], ['a', 2], ['b', 3]]);
  await call('DELETE', `/api/p/${p.token}/items/${ids[0]}`);
  items = (await call('GET', `/api/p/${p.token}`)).json().items;
  assert.deepEqual(items.map((i) => [i.title, i.no]), [['c', 1], ['b', 2]]);
  const n = (await call('POST', `/api/p/${p.token}/items`, { title: 'd' })).json();
  assert.equal(n.no, 3);
});

test('kolom Project per baris: default kosong, bisa diisi dan diubah', async () => {
  const p = (await call('POST', '/api/projects', { name: 'Kolom' })).json();
  const a = (await call('POST', `/api/p/${p.token}/items`, { title: 'x' })).json();
  assert.equal(a.project_name, '');
  const b = (await call('POST', `/api/p/${p.token}/items`, { project_name: 'Dashboard' })).json();
  assert.equal(b.project_name, 'Dashboard');
  const r = await call('PATCH', `/api/p/${p.token}/items/${a.id}`, { project_name: 'Mobile' });
  assert.equal(r.json().project_name, 'Mobile'); assert.equal(r.json().title, 'x');
  assert.equal((await call('PATCH', `/api/p/${p.token}/items/${a.id}`, { project_name: 5 })).statusCode, 400);
  assert.deepEqual((await call('GET', `/api/p/${p.token}`)).json().items.map((i) => i.project_name), ['Mobile', 'Dashboard']);
});

test('migrasi database lama tanpa project_name: data tetap utuh', async () => {
  const d = mkdtempSync(join(tmpdir(), 'pandora-mig-'));
  let a = await buildApp({ dataDir: d, staticDir: join(d, 'x') });
  const p = (await a.inject({ method: 'POST', url: '/api/projects', payload: { name: 'Lama' } })).json();
  await a.inject({ method: 'POST', url: `/api/p/${p.token}/items`, payload: { title: 'baris lama' } });
  await a.close();
  const db = new DatabaseSync(join(d, 'pandora.db'));
  db.exec('ALTER TABLE items DROP COLUMN project_name');
  db.close();
  a = await buildApp({ dataDir: d, staticDir: join(d, 'x') });
  const items = (await a.inject({ method: 'GET', url: `/api/p/${p.token}` })).json().items;
  assert.equal(items[0].title, 'baris lama'); assert.equal(items[0].project_name, '');
  await a.close();
  rmSync(d, { recursive: true, force: true });
});

test('test case: approval hanya lewat link PO, semua Pass, dan batal saat diubah', async () => {
  const t = (await call('POST', '/api/projects', { name: 'Approval' })).json().token;
  const base = `/api/p/${t}`;
  const bug = (await call('POST', `${base}/items`, { title: 'bug' })).json();
  const tc = (await call('POST', `${base}/items`, { type: 'test', title: 'Login' })).json();
  assert.equal(tc.status, 'untested');
  assert.equal(tc.no, 1); // nomor per jenis
  assert.equal((await call('PATCH', `${base}/items/${tc.id}`, { status: 'done' })).statusCode, 400);

  const po = (await call('POST', `${base}/po`, { name: 'Rina' })).json().po;
  assert.equal((await call('POST', `${base}/po`, { name: 'Lain' })).statusCode, 409);
  const view = async (h) => (await call('GET', base, undefined, h)).json().project;
  assert.equal((await view()).is_po, false);
  assert.equal((await view({ 'x-po-token': po })).is_po, true);
  assert.ok(!JSON.stringify(await view()).includes(po));

  const approve = async (key = po, rev) => (await call('POST', `${base}/approve`, { po: key, rev: rev ?? (await view()).test_rev })).statusCode;
  assert.equal(await approve(), 409); // masih untested
  await call('PATCH', `${base}/items/${tc.id}`, { status: 'pass' });
  assert.equal(await approve('salah'), 403);
  assert.equal(await approve(po, 0), 409); // daftar sudah berubah sejak dilihat
  assert.equal(await approve(), 200);

  await call('PATCH', `${base}/items/${bug.id}`, { title: 'x' });
  assert.ok((await view()).approved_at); // ubah bug tidak membatalkan
  await call('PATCH', `${base}/items/${tc.id}`, { actual: 'beda' });
  assert.equal((await view()).approved_at, null);
  assert.equal((await call('GET', `${base}/export.pdf?type=test`)).statusCode, 200);
});
