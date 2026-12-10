#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, dirname, resolve, join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = (process.env.PANDORA_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const MAX_UPLOAD = 10 * 1024 * 1024;

// Project dirujuk lewat token ATAU link lengkap (http://host/p/<token>).
function tokenOf(ref) {
  const s = String(ref).trim();
  const m = s.match(/\/p\/([^/?#\s]+)/);
  return m ? decodeURIComponent(m[1]) : s;
}

class ApiError extends Error {}

async function call(path, { method = 'GET', body, raw = false } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new ApiError(`Tidak bisa menghubungi PANDORA di ${BASE} (${e.cause?.code || e.message}). Pastikan server berjalan atau atur PANDORA_BASE_URL.`);
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = (await res.json()).error || msg; } catch { /* bukan JSON */ }
    throw new ApiError(msg);
  }
  return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
}

const ok = (data) => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }] });
const wrap = (fn) => async (args) => { try { return await fn(args); } catch (e) { return fail(e); } };

const slim = (it) => ({
  id: it.id, type: it.type, no: it.no, project_name: it.project_name, title: it.title, description: it.description, expected: it.expected, actual: it.actual,
  status: it.status, severity: it.severity,
  screenshots: (it.attachments || []).map((a) => ({ id: a.id, filename: a.filename, mime: a.mime, size: a.size })),
});

const project = z.string().describe('Token project atau link lengkapnya (http://host/p/<token>)');
const projectName = z.string().optional().describe('Isi kolom "Project" pada baris ini (bukan token project)');
const status = z.enum(['open', 'in_progress', 'done', 'untested', 'pass', 'fail']).describe('Bug: open|in_progress|done. Test case: untested|pass|fail');
const type = z.enum(['bug', 'test']).optional().describe('bug (default) = Bug List, test = Test Case');
const severity = z.enum(['low', 'medium', 'high']);

export function buildServer() {
  const server = new McpServer({ name: 'pandora', version: '0.1.0' });

  server.registerTool('create_project', {
    description: 'Buat project QA baru. Mengembalikan token dan link yang bisa dibagikan (siapa pun dengan link bisa melihat dan mengedit).',
    inputSchema: { name: z.string().min(1).max(200).describe('Nama project') },
  }, wrap(async ({ name }) => {
    const p = await call('/api/projects', { method: 'POST', body: { name } });
    return ok({ ...p, link: `${BASE}/p/${p.token}` });
  }));

  server.registerTool('get_project', {
    description: 'Ambil nama project dan ringkasan jumlah item per status.',
    inputSchema: { project },
  }, wrap(async ({ project: ref }) => {
    const t = tokenOf(ref);
    const d = await call(`/api/p/${encodeURIComponent(t)}`);
    const counts = { open: 0, in_progress: 0, done: 0 };
    const tests = { untested: 0, pass: 0, fail: 0 };
    for (const i of d.items) { const c = i.type === 'test' ? tests : counts; c[i.status] = (c[i.status] || 0) + 1; }
    return ok({ name: d.project.name, token: t, link: `${BASE}/p/${t}`, created_at: d.project.created_at, total_items: d.items.length, by_status: counts, test_cases: tests, approved_by_po: d.project.approved_at ? d.project.po_name : null });
  }));

  server.registerTool('list_items', {
    description: 'Daftar semua item QA dalam project (urut seperti di sheet), termasuk daftar screenshot-nya.',
    inputSchema: { project, type, status: status.optional() },
  }, wrap(async ({ project: ref, status: st, type: ty }) => {
    const d = await call(`/api/p/${encodeURIComponent(tokenOf(ref))}`);
    return ok(d.items.filter((i) => (!st || i.status === st) && (!ty || i.type === ty)).map(slim));
  }));

  server.registerTool('add_item', {
    description: 'Tambah bug atau test case (type=test). Semua field opsional (default bug: open, severity medium; test: untested). Approve hanya bisa dilakukan PO di web.',
    inputSchema: {
      project, type, project_name: projectName, title: z.string().optional(), description: z.string().optional().describe('Langkah reproduksi'),
      expected: z.string().optional(), actual: z.string().optional(), status: status.optional(), severity: severity.optional(),
    },
  }, wrap(async ({ project: ref, ...fields }) => ok(slim(await call(`/api/p/${encodeURIComponent(tokenOf(ref))}/items`, { method: 'POST', body: fields })))));

  server.registerTool('update_item', {
    description: 'Ubah field sebuah item (hanya field yang diberikan yang berubah).',
    inputSchema: {
      project, item_id: z.number().int().describe('id item (dari list_items), bukan nomor "no"'),
      project_name: projectName, title: z.string().optional(), description: z.string().optional(), expected: z.string().optional(), actual: z.string().optional(),
      status: status.optional(), severity: severity.optional(),
    },
  }, wrap(async ({ project: ref, item_id, ...fields }) => ok(slim(await call(`/api/p/${encodeURIComponent(tokenOf(ref))}/items/${item_id}`, { method: 'PATCH', body: fields })))));

  server.registerTool('delete_item', {
    description: 'Hapus item beserta semua screenshot-nya. Tidak bisa dibatalkan.',
    inputSchema: { project, item_id: z.number().int() },
  }, wrap(async ({ project: ref, item_id }) => {
    await call(`/api/p/${encodeURIComponent(tokenOf(ref))}/items/${item_id}`, { method: 'DELETE' });
    return ok(`Item ${item_id} dihapus.`);
  }));

  server.registerTool('add_screenshot', {
    description: 'Tambah screenshot (png/jpg/webp/gif, maks 10 MB) ke item. Beri salah satu: file_path (path file di komputer yang menjalankan MCP ini) atau data_base64.',
    inputSchema: {
      project, item_id: z.number().int(),
      file_path: z.string().optional().describe('Path file gambar lokal'),
      data_base64: z.string().optional().describe('Isi gambar dalam base64 (boleh berawalan data:image/...;base64,)'),
      filename: z.string().optional().describe('Nama file (opsional)'),
    },
  }, wrap(async ({ project: ref, item_id, file_path, data_base64, filename }) => {
    if (!!file_path === !!data_base64) throw new ApiError('Isi tepat salah satu: file_path atau data_base64.');
    let data, name = filename;
    if (file_path) {
      const buf = await readFile(resolve(file_path)).catch((e) => { throw new ApiError(`Tidak bisa membaca ${file_path}: ${e.code || e.message}`); });
      if (buf.length > MAX_UPLOAD) throw new ApiError('File melebihi 10 MB');
      data = buf.toString('base64');
      name ??= basename(file_path);
    } else {
      data = data_base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    }
    const att = await call(`/api/p/${encodeURIComponent(tokenOf(ref))}/items/${item_id}/attachments`, { method: 'POST', body: { filename: name, data } });
    return ok(att);
  }));

  server.registerTool('export_pdf', {
    description: 'Export seluruh QA list (dengan screenshot) ke file PDF. Mengembalikan path file yang disimpan.',
    inputSchema: { project, type, output_path: z.string().optional().describe('Path file .pdf tujuan. Default: folder temp.') },
  }, wrap(async ({ project: ref, output_path, type: ty }) => {
    const t = tokenOf(ref);
    const buf = await call(`/api/p/${encodeURIComponent(t)}/export.pdf?type=${ty || 'bug'}`, { raw: true });
    const out = resolve(output_path || join(tmpdir(), `pandora-${t.slice(0, 8)}-${Date.now()}.pdf`));
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, buf);
    return ok({ path: out, bytes: buf.length });
  }));

  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  await buildServer().connect(new StdioServerTransport());
  console.error(`pandora-mcp siap (PANDORA_BASE_URL=${BASE})`);
}
