import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, createReadStream, mkdirSync, writeFileSync, unlinkSync, rmSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PassThrough } from 'node:stream';
import { openDb } from './db.js';
import { buildPdf } from './pdf.js';
import { probe, makeThumb, makePdfImage } from './images.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATUSES = { bug: ['open', 'in_progress', 'done'], test: ['untested', 'pass', 'fail'] };
const SEVERITIES = ['low', 'medium', 'high'];
const TEXT_FIELDS = ['project_name', 'title', 'description', 'expected', 'actual'];
const MAX_UPLOAD = 10 * 1024 * 1024;

function sniffImage(buf) {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ['image/png', 'png'];
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return ['image/webp', 'webp'];
  if (buf.length > 6 && ['GIF87a', 'GIF89a'].includes(buf.toString('ascii', 0, 6))) return ['image/gif', 'gif'];
  return null;
}

/** TRUST_PROXY: kosong/false = mati (default); true; angka = jumlah hop; atau daftar IP/CIDR proxy tepercaya. */
export function parseTrustProxy(v) {
  if (v === undefined || v === null) return false;
  if (typeof v === 'boolean' || typeof v === 'number') return v;
  const s = String(v).trim();
  if (!s || /^(false|0|no|off)$/i.test(s)) return false;
  if (/^(true|yes|on)$/i.test(s)) return true;
  if (/^\d+$/.test(s)) return Number(s);
  return s;
}

export async function buildApp({
  dataDir, staticDir, logger = false,
  trustProxy = process.env.TRUST_PROXY,
  rateLimitIpHeader = process.env.RATE_LIMIT_IP_HEADER, // mis. cf-connecting-ip di belakang Cloudflare
  rateLimitMax = Number(process.env.RATE_LIMIT_MAX) || 600,
  createProjectMax = Number(process.env.RATE_LIMIT_CREATE_MAX) || 20,
} = {}) {
  dataDir = resolve(dataDir ?? process.env.DATA_DIR ?? join(__dirname, '../../data'));
  staticDir = resolve(staticDir ?? process.env.STATIC_DIR ?? join(__dirname, '../../frontend/dist'));
  const uploadsDir = join(dataDir, 'uploads');
  mkdirSync(uploadsDir, { recursive: true });
  const db = openDb(dataDir);

  const app = Fastify({ logger, bodyLimit: 2 * 1024 * 1024, trustProxy: parseTrustProxy(trustProxy) });

  const ipHeader = rateLimitIpHeader ? String(rateLimitIpHeader).toLowerCase() : null;
  // PENTING: harus di-await supaya hook rate limit terpasang pada semua route di bawah.
  await app.register(rateLimit, {
    global: true,
    max: rateLimitMax,
    timeWindow: '1 minute',
    keyGenerator: (req) => {
      if (ipHeader) {
        const h = req.headers[ipHeader];
        const v = Array.isArray(h) ? h[0] : h;
        if (v) return String(v).split(',')[0].trim();
      }
      return req.ip;
    },
  });
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD, files: 1 } });

  app.setErrorHandler((err, req, reply) => {
    const code = err.statusCode ?? 500;
    if (code === 413 || err.code === 'FST_REQ_FILE_TOO_LARGE') return reply.code(413).send({ error: 'File melebihi 10 MB' });
    if (code === 429) return reply.code(429).send({ error: 'Terlalu banyak permintaan, coba lagi sebentar' });
    if (code >= 500) { req.log.error(err); return reply.code(500).send({ error: 'Kesalahan server' }); }
    return reply.code(code).send({ error: err.message });
  });

  const q = {
    projectByToken: db.prepare('SELECT * FROM projects WHERE token = ?'),
    insertProject: db.prepare('INSERT INTO projects (token, name) VALUES (?, ?)'),
    renameProject: db.prepare('UPDATE projects SET name = ? WHERE id = ?'),
    deleteProject: db.prepare('DELETE FROM projects WHERE id = ?'),
    unapprove: db.prepare('UPDATE projects SET approved_at = NULL, test_rev = test_rev + 1 WHERE id = ?'),
    claimPo: db.prepare('UPDATE projects SET po_token = ?, po_name = ? WHERE id = ? AND po_token IS NULL'),
    approve: db.prepare("UPDATE projects SET approved_at = datetime('now') WHERE id = ?"),
    items: db.prepare('SELECT * FROM items WHERE project_id = ? ORDER BY position, id'),
    item: db.prepare('SELECT * FROM items WHERE id = ? AND project_id = ?'),
    nextNo: db.prepare('SELECT COALESCE(MAX(no),0)+1 AS n, COALESCE(MAX(position),0)+1 AS p FROM items WHERE project_id = ? AND type = ?'),
    insertItem: db.prepare('INSERT INTO items (project_id, no, project_name, title, description, expected, actual, status, severity, position, type) VALUES (?,?,?,?,?,?,?,?,?,?,?)'),
    deleteItem: db.prepare('DELETE FROM items WHERE id = ?'),
    setPos: db.prepare('UPDATE items SET position = ? WHERE id = ? AND project_id = ?'),
    setNo: db.prepare('UPDATE items SET no = ? WHERE id = ?'),
    atts: db.prepare('SELECT a.* FROM attachments a JOIN items i ON i.id = a.item_id WHERE i.project_id = ? ORDER BY a.id'),
    attsOfItem: db.prepare('SELECT * FROM attachments WHERE item_id = ?'),
    att: db.prepare('SELECT a.*, i.project_id FROM attachments a JOIN items i ON i.id = a.item_id WHERE a.id = ? AND i.project_id = ?'),
    insertAtt: db.prepare('INSERT INTO attachments (item_id, filename, stored, mime, size) VALUES (?,?,?,?,?)'),
    deleteAtt: db.prepare('DELETE FROM attachments WHERE id = ?'),
    touch: db.prepare("UPDATE items SET updated_at = datetime('now') WHERE id = ?"),
  };

  const publicAtt = (a) => ({ id: a.id, item_id: a.item_id, filename: a.filename, mime: a.mime, size: a.size, created_at: a.created_at });
  const pathOf = (projectId, stored) => join(uploadsDir, String(projectId), stored);
  const thumbName = (stored) => `${stored.replace(/\.[^.]+$/, '')}.thumb.webp`;
  function rmQuiet(path) { try { unlinkSync(path); } catch { /* sudah hilang */ } }
  const rmAttFiles = (projectId, a) => { rmQuiet(pathOf(projectId, a.stored)); rmQuiet(pathOf(projectId, thumbName(a.stored))); };

  // Nomor tampil (no) selalu 1..N sesuai urutan baris.
  function renumber(projectId) {
    const count = { bug: 0, test: 0 };
    for (const it of q.items.all(projectId)) { const no = ++count[it.type]; if (it.no !== no) q.setNo.run(no, it.id); }
  }

  function loadProject(req, reply) {
    const p = q.projectByToken.get(req.params.token);
    if (!p) { reply.code(404).send({ error: 'Project tidak ditemukan' }); return null; }
    return p;
  }

  // Setiap perubahan pada test case membatalkan approval PO.
  const touched = (p, item) => { if (item.type === 'test') q.unapprove.run(p.id); };

  function snapshot(p, po) {
    const items = q.items.all(p.id);
    const atts = q.atts.all(p.id).map(publicAtt);
    return {
      // po_token sengaja tidak pernah dikirim; hanya jawaban "apakah token Anda cocok".
      project: {
        id: p.id, name: p.name, token: p.token, created_at: p.created_at,
        po_name: p.po_name, approved_at: p.approved_at, test_rev: p.test_rev, is_po: !!p.po_token && po === p.po_token,
      },
      items: items.map((it) => ({ ...it, attachments: atts.filter((a) => a.item_id === it.id) })),
    };
  }

  function validateFields(body, { partial, type }) {
    const out = {};
    for (const f of TEXT_FIELDS) {
      if (body[f] === undefined) continue;
      if (typeof body[f] !== 'string' || body[f].length > 20000) return { error: `Field ${f} tidak valid` };
      out[f] = body[f];
    }
    if (body.status !== undefined) {
      if (!STATUSES[type].includes(body.status)) return { error: 'status tidak valid' };
      out.status = body.status;
    }
    if (body.severity !== undefined) {
      if (!SEVERITIES.includes(body.severity)) return { error: 'severity tidak valid' };
      out.severity = body.severity;
    }
    if (!partial && Object.keys(out).length === 0) out.title = '';
    return { fields: out };
  }

  app.get('/healthz', async () => ({ ok: true }));

  app.post('/api/projects', { config: { rateLimit: { max: createProjectMax, timeWindow: '1 minute' } } }, async (req, reply) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name || name.length > 200) return reply.code(400).send({ error: 'Nama project wajib (maks 200 karakter)' });
    const token = randomBytes(16).toString('base64url');
    const r = q.insertProject.run(token, name);
    return reply.code(201).send({ id: Number(r.lastInsertRowid), token, name });
  });

  app.get('/api/p/:token', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    return snapshot(p, req.headers['x-po-token']);
  });

  // Link PO dibuat sekali saja: yang pertama mengklaim memegang tombol Approve.
  app.post('/api/p/:token/po', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const name = String(req.body?.name ?? '').trim();
    if (!name || name.length > 100) return reply.code(400).send({ error: 'Nama PO wajib (maks 100 karakter)' });
    const po = randomBytes(16).toString('base64url');
    if (!q.claimPo.run(po, name, p.id).changes) return reply.code(409).send({ error: `Link PO sudah dibuat (${p.po_name})` });
    return reply.code(201).send({ po });
  });

  app.post('/api/p/:token/approve', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    if (!p.po_token || req.body?.po !== p.po_token) return reply.code(403).send({ error: 'Hanya link PO yang bisa approve' });
    if (req.body?.rev !== p.test_rev) return reply.code(409).send({ error: 'Test case berubah sejak Anda membukanya. Cek lagi lalu approve.' });
    const tests = q.items.all(p.id).filter((i) => i.type === 'test');
    if (!tests.length || tests.some((i) => i.status !== 'pass')) return reply.code(409).send({ error: 'Approve hanya bisa bila semua test case Pass' });
    q.approve.run(p.id);
    return { ok: true };
  });

  app.patch('/api/p/:token', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const name = String(req.body?.name ?? '').trim();
    if (!name || name.length > 200) return reply.code(400).send({ error: 'Nama tidak valid' });
    q.renameProject.run(name, p.id);
    return { ok: true };
  });

  app.delete('/api/p/:token', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    q.deleteProject.run(p.id);
    rmSync(join(uploadsDir, String(p.id)), { recursive: true, force: true });
    return { ok: true };
  });

  app.post('/api/p/:token/items', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const type = req.body?.type ?? 'bug';
    if (!Object.hasOwn(STATUSES, type)) return reply.code(400).send({ error: 'type tidak valid' });
    const { fields, error } = validateFields(req.body ?? {}, { partial: false, type });
    if (error) return reply.code(400).send({ error });
    const { n, p: pos } = q.nextNo.get(p.id, type);
    const f = { project_name: '', title: '', description: '', expected: '', actual: '', status: STATUSES[type][0], severity: 'medium', ...fields };
    const r = q.insertItem.run(p.id, n, f.project_name, f.title, f.description, f.expected, f.actual, f.status, f.severity, pos, type);
    const item = q.item.get(Number(r.lastInsertRowid), p.id);
    touched(p, item);
    return reply.code(201).send({ ...item, attachments: [] });
  });

  app.patch('/api/p/:token/items/:id', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const item = q.item.get(Number(req.params.id), p.id);
    if (!item) return reply.code(404).send({ error: 'Item tidak ditemukan' });
    const { fields, error } = validateFields(req.body ?? {}, { partial: true, type: item.type });
    if (error) return reply.code(400).send({ error });
    const keys = Object.keys(fields);
    if (keys.length) {
      db.prepare(`UPDATE items SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
        .run(...keys.map((k) => fields[k]), item.id);
      touched(p, item);
    }
    const updated = q.item.get(item.id, p.id);
    return { ...updated, attachments: q.attsOfItem.all(item.id).map(publicAtt) };
  });

  app.delete('/api/p/:token/items/:id', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const item = q.item.get(Number(req.params.id), p.id);
    if (!item) return reply.code(404).send({ error: 'Item tidak ditemukan' });
    for (const a of q.attsOfItem.all(item.id)) rmAttFiles(p.id, a);
    q.deleteItem.run(item.id);
    renumber(p.id);
    touched(p, item);
    return { ok: true };
  });

  app.post('/api/p/:token/items/reorder', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.every(Number.isInteger)) return reply.code(400).send({ error: 'ids harus array angka' });
    db.exec('BEGIN');
    try { ids.forEach((id, i) => q.setPos.run(i + 1, id, p.id)); renumber(p.id); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { ok: true };
  });

  async function saveAttachment(p, item, buf, filename) {
    const sniffed = sniffImage(buf);
    if (!sniffed) return { error: 'File bukan gambar yang didukung (png, jpg, webp, gif)' };
    const [mime, ext] = sniffed;
    let thumb;
    try { await probe(buf); thumb = await makeThumb(buf); } catch { return { error: 'File gambar rusak atau tidak bisa dibaca' }; }
    const stored = `${randomUUID()}.${ext}`;
    mkdirSync(join(uploadsDir, String(p.id)), { recursive: true });
    writeFileSync(pathOf(p.id, stored), buf);
    writeFileSync(pathOf(p.id, thumbName(stored)), thumb);
    const safeName = String(filename || `screenshot.${ext}`).replace(/[\r\n\\/]/g, '_').slice(0, 200);
    const r = q.insertAtt.run(item.id, safeName, stored, mime, buf.length);
    q.touch.run(item.id);
    touched(p, item);
    return { att: publicAtt({ id: Number(r.lastInsertRowid), item_id: item.id, filename: safeName, mime, size: buf.length, created_at: new Date().toISOString() }) };
  }

  app.post('/api/p/:token/items/:id/attachments', { bodyLimit: Math.ceil(MAX_UPLOAD * 1.4) + 4096 }, async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const item = q.item.get(Number(req.params.id), p.id);
    if (!item) return reply.code(404).send({ error: 'Item tidak ditemukan' });
    let buf, filename;
    if (req.isMultipart()) {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: 'File wajib diisi' });
      buf = await file.toBuffer();
      if (file.file.truncated) return reply.code(413).send({ error: 'File melebihi 10 MB' });
      filename = file.filename;
    } else {
      // JSON {filename, data(base64)} untuk MCP/skrip
      const b = req.body ?? {};
      if (typeof b.data !== 'string') return reply.code(400).send({ error: 'data (base64) wajib diisi' });
      buf = Buffer.from(b.data, 'base64');
      if (buf.length > MAX_UPLOAD) return reply.code(413).send({ error: 'File melebihi 10 MB' });
      filename = b.filename;
    }
    const res = await saveAttachment(p, item, buf, filename);
    if (res.error) return reply.code(415).send({ error: res.error });
    return reply.code(201).send(res.att);
  });

  app.delete('/api/p/:token/attachments/:id', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const a = q.att.get(Number(req.params.id), p.id);
    if (!a) return reply.code(404).send({ error: 'Lampiran tidak ditemukan' });
    rmAttFiles(p.id, a);
    q.deleteAtt.run(a.id);
    touched(p, q.item.get(a.item_id, p.id));
    return { ok: true };
  });

  app.get('/api/p/:token/files/:id', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const a = q.att.get(Number(req.params.id), p.id);
    const path = a && pathOf(p.id, a.stored);
    if (!a || !existsSync(path)) return reply.code(404).send({ error: 'File tidak ditemukan' });
    return reply
      .header('Content-Type', a.mime)
      .header('Cache-Control', 'private, max-age=86400')
      .header('X-Content-Type-Options', 'nosniff')
      .send(createReadStream(path));
  });

  // Thumbnail WebP (~400 px). Dibuat saat upload; dibuat ulang bila filenya hilang.
  app.get('/api/p/:token/files/:id/thumb', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const a = q.att.get(Number(req.params.id), p.id);
    const orig = a && pathOf(p.id, a.stored);
    if (!a || !existsSync(orig)) return reply.code(404).send({ error: 'File tidak ditemukan' });
    const tpath = pathOf(p.id, thumbName(a.stored));
    if (!existsSync(tpath)) {
      try { writeFileSync(tpath, await makeThumb(readFileSync(orig))); }
      catch { return reply.code(404).send({ error: 'Thumbnail tidak bisa dibuat' }); }
    }
    return reply
      .header('Content-Type', 'image/webp')
      .header('Cache-Control', 'private, max-age=86400')
      .header('X-Content-Type-Options', 'nosniff')
      .send(createReadStream(tpath));
  });

  app.get('/api/p/:token/export.pdf', async (req, reply) => {
    const p = loadProject(req, reply); if (!p) return;
    const type = req.query.type === 'test' ? 'test' : 'bug';
    const items = q.items.all(p.id).filter((i) => i.type === type);
    const images = new Map();
    for (const a of q.atts.all(p.id)) {
      if (!images.has(a.item_id)) images.set(a.item_id, []);
      try {
        images.get(a.item_id).push({ filename: a.filename, ...(await makePdfImage(readFileSync(pathOf(p.id, a.stored)))) });
      } catch {
        images.get(a.item_id).push({ filename: a.filename, error: true });
      }
    }
    const stream = new PassThrough();
    buildPdf({ project: p, items, images, type }, stream);
    const fname = p.name.replace(/[^\w\-]+/g, '_').slice(0, 60) || 'pandora';
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="${fname}-${type === 'test' ? 'testcase' : 'qa'}.pdf"`)
      .send(stream);
  });

  if (existsSync(staticDir)) {
    app.register(fastifyStatic, { root: staticDir });
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0];
      // Fallback SPA hanya untuk halaman (tanpa ekstensi); aset yang hilang tetap 404.
      if (req.method === 'GET' && !path.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(path)) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Tidak ditemukan' });
    });
  }

  app.addHook('onClose', async () => db.close());
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await buildApp({ logger: true });
  const port = Number(process.env.PORT ?? 3000);
  app.listen({ port, host: process.env.HOST ?? '127.0.0.1' }).catch((e) => { app.log.error(e); process.exit(1); });
}
