# PANDORA — QA list per project, dengan screenshot (MVP)

Masalah: screenshot tidak bisa dilihat rapi di Excel. Solusi: sheet QA berbasis link, tiap baris punya screenshot yang tampil langsung.

## Keputusan (dari diskusi)
- Akses: **by link**. Siapa pun yang punya link project boleh lihat dan edit. Tanpa login. Tidak ada daftar project publik.
- Tampilan: **grid ala spreadsheet** (edit langsung di sel), kolom screenshot menampilkan thumbnail.
- Export: **PDF** dengan screenshot tertanam.
- Mulai dari nol (tanpa import Excel).
- **MCP server** disediakan supaya agent bisa baca/tulis QA list.
- Kolom "QA Tester" ditunda.
- Jalan lokal dulu, lalu dipublikasikan lewat tunnel (setup oleh Spartan, lihat BRIEF-TUNNEL.md).

## Peran
- Odysseus: product manager (spesifikasi, prioritas, penerimaan hasil).
- Spartan: developer (membangun FE, BE, MCP) dan setup tunnel.
- Heimdall: QA tester (menguji hasil build terhadap kriteria penerimaan di BUILD-BRIEF.md).

## Stack
- BE: Fastify + TypeScript, SQLite (better-sqlite3), @fastify/multipart, @fastify/static, @fastify/rate-limit, pdfkit (PDF tanpa browser).
- FE: React + Vite + TypeScript + Tailwind, TanStack Table untuk grid (sel kustom, bukan library spreadsheet berat).
- MCP: @modelcontextprotocol/sdk (stdio), memanggil REST API.
- Satu port: Fastify juga menyajikan hasil build FE, jadi tunnel cukup satu.

## Struktur folder
```
PANDORA/
  backend/    Fastify API + SQLite + upload
  frontend/   React app
  mcp/        MCP server
  data/       pandora.db + uploads/  (di-gitignore, harus persisten)
```

## Model data
- projects: id, token (acak, 22+ karakter), name, created_at
- items: id, project_id, no, project_name (kolom "Project" per baris, teks bebas), title, description (langkah), expected, actual, status (open | in_progress | done), severity (low | medium | high), position, created_at, updated_at
- attachments: id, item_id, filename, mime, size, created_at (file di data/uploads/<project>/<uuid>.<ext>)

## API (REST, prefix /api)
- POST /projects -> {id, token, name} (halaman utama: "Buat project")
- (path sebenarnya: `/api/p/:token/...`; halaman FE ada di `/p/:token`)
- GET /api/p/:token -> project + items + attachments
- POST /p/:token/items, PATCH /p/:token/items/:id, DELETE /p/:token/items/:id, POST /p/:token/items/reorder
- POST /p/:token/items/:id/attachments (multipart, maks 10 MB, hanya png/jpg/webp/gif)
- DELETE /p/:token/attachments/:id
- GET /p/:token/files/:attachmentId (gambar)
- GET /p/:token/export.pdf
- GET /healthz

Link yang dibagikan: `https://<host>/p/<token>`.

## Layar FE
1. Beranda: input nama, tombol "Buat project", menampilkan link yang bisa disalin. Link tersimpan di localStorage browser ("project terakhir").
2. Sheet project: grid kolom No, Project, Judul, Langkah, Expected, Actual, Screenshot, Status, Severity. Edit inline, tambah baris, hapus, urut ulang. Filter status, pencarian.
3. Sel screenshot: thumbnail, klik untuk lightbox. **Paste dari clipboard (Ctrl+V)** pada baris terpilih, drag-drop, atau tombol upload.
4. Tombol "Export PDF" dan "Salin link".
5. Penyimpanan: simpan otomatis per sel. Refresh berkala (polling ~10 dtk) supaya perubahan orang lain muncul. Konflik: yang terakhir menang. Realtime penuh ditunda.

## MCP tools
create_project, get_project, list_items, add_item, update_item, delete_item, add_screenshot (dari path file atau base64), export_pdf (mengembalikan path file).
Konfigurasi: PANDORA_BASE_URL (default http://localhost:3000). Project dirujuk lewat token/link.

## Keamanan minimum (karena akan publik lewat tunnel)
- Token acak panjang; tidak ada endpoint yang membuka daftar project.
- Batas upload 10 MB, validasi tipe gambar dari isi file (bukan hanya ekstensi), nama file di disk dibuat server.
- Rate limit per IP; batas ukuran body.
- Siapa pun dengan link bisa menghapus data: backup data/ berkala.

## Urutan kerja
1. BE: skema, CRUD, upload, file serving.
2. FE: beranda + grid + paste/upload screenshot.
3. Export PDF.
4. MCP server.
5. Satu port + build, lalu brief ke Spartan untuk tunnel.

## Fase 2 (tidak masuk MVP)
Link read-only terpisah dari link edit, realtime multi-user, anotasi gambar, kolom QA Tester, import Excel, riwayat perubahan, login.
