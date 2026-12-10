# Brief build PANDORA (untuk Spartan, developer)

Baca dulu `SPEC.md` di folder ini. Itu sumber kebenaran untuk fitur, model data, API, dan hal yang ditunda.

## Titik awal yang sudah ada (draft dari PM, BELUM diuji)
- `package.json` root (npm workspaces: backend, frontend, mcp), `.gitignore`.
- `backend/`: Fastify + `node:sqlite` (bawaan Node 24, tanpa kompilasi native) + multipart + rate-limit + pdfkit.
  - `src/db.js`, `src/pdf.js`, `src/server.js` (semua route di SPEC sudah ditulis, `buildApp()` diekspor untuk test).
  - Dependensi sudah di-install. Belum pernah dijalankan: anggap mungkin ada bug. Perbaiki atau tulis ulang bila perlu, tapi pertahankan kontrak API di SPEC.
- `frontend/`, `mcp/`: folder kosong (`src/` saja).

Boleh mengubah apa pun selama kriteria di bawah terpenuhi. Beri tahu PM bila menyimpang dari SPEC.

## Yang perlu dikerjakan
1. **Backend**: jalankan dan uji. Tambah test (`node --test`) untuk: buat project, CRUD item, upload png via multipart dan via JSON base64, tolak file bukan gambar, tolak token salah (404), hapus item ikut menghapus file, export PDF menghasilkan file valid.
2. **Frontend** (React + Vite, JSX atau TS bebas), ikuti "Layar FE" di SPEC: beranda, sheet berbentuk grid dengan edit inline, kolom screenshot dengan thumbnail dan lightbox, paste Ctrl+V / drag-drop / tombol upload, filter status, pencarian, salin link, Export PDF, polling ~10 dtk. Dev server Vite harus mem-proxy `/api` ke backend.
3. **Satu port**: `npm run build` lalu `npm run start` menyajikan API dan FE di port 3000 (backend sudah menyajikan `frontend/dist` bila ada).
4. **MCP server** di `mcp/` (stdio, `@modelcontextprotocol/sdk`). Tools: `create_project`, `get_project`, `list_items`, `add_item`, `update_item`, `delete_item`, `add_screenshot` (path file atau base64), `export_pdf` (simpan ke path dan kembalikan path). Env `PANDORA_BASE_URL` (default http://localhost:3000). Tulis README singkat cara memasangnya di klien MCP.
5. `README.md` di root: cara install, dev, build, start, env (`PORT`, `HOST`, `DATA_DIR`, `STATIC_DIR`), lokasi data.

## Kriteria penerimaan (dipakai Heimdall untuk menguji)
- A1. Dari beranda, buat project bernama "Demo" dan dapat link `/p/<token>`; link dibuka di browser lain menampilkan sheet yang sama.
- A2. Tambah baris, isi Judul/Langkah/Expected/Actual, ubah Status dan Severity; refresh halaman: data tetap.
- A3. Copy screenshot ke clipboard, pilih baris, Ctrl+V: thumbnail muncul di baris itu. Upload dan drag-drop juga bekerja. Klik thumbnail membuka gambar penuh. Hapus screenshot bekerja.
- A4. File non-gambar atau di atas 10 MB ditolak dengan pesan jelas.
- A5. Dua browser membuka link yang sama: perubahan satu pihak muncul di pihak lain dalam ~15 detik.
- A6. Export PDF: berisi semua item beserta screenshot (png/jpg) dan bisa dibuka.
- A7. Token salah menghasilkan 404, tidak ada endpoint yang membuka daftar project.
- A8. Hapus item menghapus file gambarnya dari `data/uploads`.
- A9. MCP: dari klien MCP, buat project, tambah item, tambah screenshot, list item, export PDF; hasilnya terlihat di FE.
- A10. `npm run build && npm run start` dari nol (clone bersih + `npm install`) berjalan di satu port.

## Jangan dikerjakan sekarang (fase 2)
Login, link read-only, realtime, anotasi gambar, kolom QA Tester, import Excel.

## Setelah build lolos uji
PM akan meminta setup tunnel memakai `BRIEF-TUNNEL.md` (juga untuk Spartan). Jangan setup tunnel sebelum diminta.

## Hasil yang diharapkan dari tugas ini
Kode jalan di lokal pada http://localhost:3000, test backend lulus, README ada, dan laporan singkat: apa yang selesai, apa yang menyimpang dari SPEC, cara menjalankan.
