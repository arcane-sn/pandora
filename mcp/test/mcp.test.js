import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { buildApp } from '../../backend/src/server.js';

const here = dirname(fileURLToPath(import.meta.url));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let app, dir, client, base;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pandora-mcp-'));
  app = await buildApp({ dataDir: join(dir, 'data'), staticDir: join(dir, 'x') });
  await app.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${app.server.address().port}`;
  client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [join(here, '../src/index.js')],
    env: { ...process.env, PANDORA_BASE_URL: base },
  }));
});
after(async () => { await client?.close(); await app?.close(); rmSync(dir, { recursive: true, force: true }); });

const run = async (name, args) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content[0].text;
  return { isError: !!r.isError, text, json: r.isError ? null : (() => { try { return JSON.parse(text); } catch { return text; } })() };
};

test('daftar tool lengkap', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(),
    ['add_item', 'add_screenshot', 'create_project', 'delete_item', 'export_pdf', 'get_project', 'list_items', 'update_item']);
});

test('alur lengkap: project -> item -> screenshot -> list -> pdf -> hapus', async () => {
  const p = (await run('create_project', { name: 'Via MCP' })).json;
  assert.ok(p.token && p.link.endsWith(`/p/${p.token}`));

  const it = (await run('add_item', { project: p.link, title: 'Tombol rusak', description: 'klik', severity: 'high', project_name: 'Web' })).json;
  assert.equal(it.severity, 'high'); assert.equal(it.project_name, 'Web');
  const up = (await run('update_item', { project: p.token, item_id: it.id, status: 'in_progress', actual: 'tidak ada reaksi' })).json;
  assert.equal(up.status, 'in_progress');

  const file = join(dir, 'shot.png'); writeFileSync(file, PNG);
  const a1 = await run('add_screenshot', { project: p.token, item_id: it.id, file_path: file });
  assert.equal(a1.json.mime, 'image/png'); assert.equal(a1.json.filename, 'shot.png');
  const a2 = await run('add_screenshot', { project: p.token, item_id: it.id, data_base64: `data:image/png;base64,${PNG.toString('base64')}`, filename: 'b64.png' });
  assert.equal(a2.json.filename, 'b64.png');

  const list = (await run('list_items', { project: p.token })).json;
  assert.equal(list.length, 1); assert.equal(list[0].screenshots.length, 2);
  assert.equal((await run('list_items', { project: p.token, status: 'done' })).json.length, 0);
  const gp = (await run('get_project', { project: p.link })).json;
  assert.equal(gp.total_items, 1); assert.equal(gp.by_status.in_progress, 1);

  // terlihat di API yang dipakai FE
  const snap = await (await fetch(`${base}/api/p/${p.token}`)).json();
  assert.equal(snap.items[0].attachments.length, 2);

  const out = join(dir, 'out', 'qa.pdf');
  const pdf = (await run('export_pdf', { project: p.token, output_path: out })).json;
  assert.equal(pdf.path, out);
  assert.equal(readFileSync(out).subarray(0, 5).toString(), '%PDF-');

  assert.equal((await run('delete_item', { project: p.token, item_id: it.id })).isError, false);
  assert.equal((await run('list_items', { project: p.token })).json.length, 0);
});

test('error: token salah, file bukan gambar, argumen ganda', async () => {
  const bad = await run('get_project', { project: 'tokensalahsalahsalah' });
  assert.equal(bad.isError, true); assert.match(bad.text, /tidak ditemukan/i);
  const p = (await run('create_project', { name: 'E' })).json;
  const it = (await run('add_item', { project: p.token, title: 'x' })).json;
  const txt = join(dir, 'a.txt'); writeFileSync(txt, 'bukan gambar');
  const r = await run('add_screenshot', { project: p.token, item_id: it.id, file_path: txt });
  assert.equal(r.isError, true); assert.match(r.text, /bukan gambar/);
  assert.equal((await run('add_screenshot', { project: p.token, item_id: it.id })).isError, true);
  assert.equal((await run('add_screenshot', { project: p.token, item_id: it.id, file_path: join(dir, 'tidakada.png') })).isError, true);
});
