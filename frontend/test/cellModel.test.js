import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { CellModel } from '../src/cellModel.js';

afterEach(() => mock.timers.reset());
const tick = () => new Promise((r) => setImmediate(r));

function make(value = 'awal', saveImpl) {
  const saved = [];
  const m = new CellModel({ value, save: async (v) => { saved.push(v); if (saveImpl) await saveImpl(v); } });
  return { m, saved };
}

test('B2 (skenario Heimdall): fokus tanpa mengetik, orang lain mengubah, blur -> TIDAK menulis nilai basi', async () => {
  const { m, saved } = make('lama');
  // A fokus ke sel (tanpa mengetik); B mengubah lewat API; polling A membawa nilai baru
  m.setRemote('REMOTE-B');
  assert.equal(m.text, 'REMOTE-B');
  // A pindah fokus (blur) -> flush
  await m.flush();
  assert.deepEqual(saved, [], 'tidak boleh ada penyimpanan');
  assert.equal(m.text, 'REMOTE-B');
});

test('B2: sel yang sedang diedit tidak ditimpa polling; commit pengguna tetap tersimpan', async () => {
  const { m, saved } = make('lama');
  m.input('ketikan A');
  m.setRemote('REMOTE-B');
  assert.equal(m.text, 'ketikan A');
  await m.flush();
  assert.deepEqual(saved, ['ketikan A']);
  assert.equal(m.status, 'idle');
});

test('B6: autosave debounce 800 ms, satu simpan untuk banyak ketikan', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const { m, saved } = make('');
  m.input('a'); mock.timers.tick(500);
  m.input('ab'); mock.timers.tick(500);
  m.input('abc'); mock.timers.tick(799);
  assert.deepEqual(saved, []);
  assert.equal(m.status, 'dirty');
  mock.timers.tick(1);
  await tick(); await tick();
  assert.deepEqual(saved, ['abc']);
  assert.equal(m.status, 'idle');
});

test('B6: simpan gagal -> teks dipertahankan, status error, dicoba ulang otomatis sampai berhasil', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  let fail = true;
  const { m, saved } = make('x', async () => { if (fail) throw new Error('server mati'); });
  m.input('penting');
  mock.timers.tick(800); await tick(); await tick();
  assert.equal(m.status, 'error');
  assert.equal(m.error, 'server mati');
  assert.equal(m.text, 'penting', 'teks tidak boleh dikosongkan');
  m.setRemote('dari server'); // polling tidak boleh menimpa teks yang gagal tersimpan
  assert.equal(m.text, 'penting');
  fail = false;
  mock.timers.tick(5000); await tick(); await tick();
  assert.equal(m.status, 'idle');
  assert.equal(saved.at(-1), 'penting');
  assert.equal(m.dirty, false);
});

test('B6: mengetik saat sedang menyimpan -> disimpan lagi, tidak ada yang hilang', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  let release;
  const { m, saved } = make('', () => new Promise((r) => { release = r; }));
  m.input('satu'); mock.timers.tick(800); await tick();
  assert.equal(m.status, 'saving');
  m.input('satu dua');
  release(); await tick(); await tick();
  assert.equal(m.status, 'dirty');
  mock.timers.tick(800); await tick();
  release(); await tick(); await tick();
  assert.deepEqual(saved, ['satu', 'satu dua']);
  assert.equal(m.status, 'idle');
});

test('Esc membuang perubahan; dispose menyimpan sisa perubahan', async () => {
  const a = make('asli');
  a.m.input('coba'); a.m.revert();
  assert.equal(a.m.text, 'asli'); await a.m.flush(); assert.deepEqual(a.saved, []);
  const b = make('asli');
  b.m.input('belum tersimpan');
  await b.m.dispose();
  assert.deepEqual(b.saved, ['belum tersimpan']);
});

test('mengembalikan teks ke nilai semula tidak menyimpan apa pun', async () => {
  const { m, saved } = make('sama');
  m.input('sama!'); m.input('sama');
  assert.equal(m.dirty, false);
  await m.flush();
  assert.deepEqual(saved, []);
});
