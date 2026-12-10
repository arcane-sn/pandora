# PANDORA

QA list per project dengan **screenshot yang langsung terlihat di list** (pengganti sheet Excel yang tidak bisa menampilkan gambar dengan rapi).

- **Akses berbasis link**: siapa pun yang punya link `/p/<token>` bisa melihat dan mengedit. Tanpa login. Tidak ada daftar project publik; token acak 22 karakter.
- **Grid ala spreadsheet**: edit langsung di sel, tersimpan otomatis. Kolom Screenshot berisi thumbnail (klik = lightbox).
- **Tempel screenshot**: klik baris, lalu `Ctrl+V` / `⌘+V`. Bisa juga drag-drop atau tombol `＋`.
- **Export PDF** dengan screenshot tertanam (png/jpg).
- **MCP server** (stdio) untuk agent: lihat [mcp/README.md](mcp/README.md).
- Satu port: backend Fastify juga menyajikan hasil build frontend.

Stack: Fastify + `node:sqlite` (bawaan Node) · React + Vite · pdfkit · sharp (thumbnail/resize gambar, binari prebuilt, tanpa kompilasi) · MCP SDK. Butuh **Node ≥ 22.5** (diuji di Node 24).

## Jalankan (produksi lokal, satu port)

```bash
npm install
npm run build      # build frontend ke frontend/dist
npm run start      # http://localhost:3000
```

Buka http://localhost:3000, isi nama project, klik **Buat project**, lalu bagikan link-nya.
Setelah mengubah frontend, jalankan `npm run build` lagi (server tidak perlu di-restart).

## Development

```bash
npm run dev:be     # backend di :3000 (auto-reload)
npm run dev:fe     # Vite di http://localhost:5173, /api di-proxy ke :3000
```

## Test

```bash
npm test           # backend (rate limit, PDF, thumbnail, CRUD), model sel frontend, dan MCP (end-to-end lewat stdio)
```

## Konfigurasi (environment)

| Variabel | Default | Arti |
|---|---|---|
| `PORT` | `3000` | port HTTP |
| `HOST` | `127.0.0.1` | alamat bind. Pakai `0.0.0.0` untuk akses dari jaringan lain |
| `DATA_DIR` | `<root>/data` | lokasi database dan upload |
| `STATIC_DIR` | `<root>/frontend/dist` | folder hasil build frontend |
| `TRUST_PROXY` | *(mati)* | percayai header `X-Forwarded-For`? `true`, angka hop (mis. `1`), atau IP/CIDR proxy. **Biarkan mati saat lokal**, kalau tidak klien bisa memalsukan IP |
| `RATE_LIMIT_IP_HEADER` | *(kosong)* | nama header berisi IP asli klien untuk rate limit, mis. `cf-connecting-ip` |
| `RATE_LIMIT_MAX` | `600` | permintaan per IP per menit (global) |
| `RATE_LIMIT_CREATE_MAX` | `20` | pembuatan project per IP per menit |

### Rate limit di belakang tunnel

Rate limit dihitung per IP. Di belakang tunnel, semua permintaan tampak datang dari IP tunnel kecuali IP asli dibaca dari header:

- **Cloudflare Tunnel / Cloudflare**: `RATE_LIMIT_IP_HEADER=cf-connecting-ip`. Cloudflare selalu menimpa header ini dengan IP asli klien, jadi tidak bisa dipalsukan selama server hanya bisa dicapai lewat tunnel (bind `HOST=127.0.0.1`, default).
- **Proxy lain yang memakai `X-Forwarded-For`**: `TRUST_PROXY=1` (satu hop tepercaya), jangan `true` bila proxy tidak menimpa header itu.
- **Jangan** mengisi keduanya saat server bisa diakses langsung tanpa tunnel (mis. `HOST=0.0.0.0`): header bisa dipalsukan dan rate limit bisa dihindari.
- Penolakan berupa HTTP `429` dengan pesan "Terlalu banyak permintaan". Header `x-ratelimit-*` dikirim di setiap respons.

## Data

Semua data ada di `DATA_DIR` (default `data/`, di-gitignore):

- `pandora.db` (SQLite, mode WAL: ikut salin `pandora.db-wal` dan `-shm` bila ada, atau hentikan server dulu)
- `uploads/<project-id>/<uuid>.<ext>` (screenshot)

**Backup**: salin seluruh folder `data/` secara berkala. Karena siapa pun dengan link bisa menghapus data, backup itu penting.

## API ringkas

Prefix `/api`. Project dirujuk lewat token di path (`/api/p/:token/...`).

| Method & path | Fungsi |
|---|---|
| `POST /api/projects` `{name}` | buat project, balas `{id, token, name}` |
| `GET /api/p/:token` | project + item + lampiran |
| `PATCH` / `DELETE /api/p/:token` | ganti nama / hapus project |
| `POST /api/p/:token/items`, `PATCH`/`DELETE …/items/:id`, `POST …/items/reorder {ids}` | baris |
| `POST …/items/:id/attachments` | multipart `file`, atau JSON `{filename, data(base64)}`; maks 10 MB; png/jpg/webp/gif (dicek dari isi file) |
| `DELETE …/attachments/:id`, `GET …/files/:id` | hapus / ambil gambar asli |
| `GET …/files/:id/thumb` | thumbnail WebP lebar ≤ 400 px (dibuat saat upload, disimpan di samping file asli) |
| `GET …/export.pdf` | PDF (gambar dikecilkan ke ≤ 1600 px, JPEG) |
| `GET /healthz` | cek hidup |

Token salah → 404. Rate limit per IP (600/menit, 20 pembuatan project/menit).

## Test Case + approval PO

Tab **Test Case** (hasil Untested / Pass / Fail) ada di project yang sama. PO klik **Jadi approver (PO)** sekali dan menyimpan link PO (`…#po=…`); hanya link itu yang bisa approve, bila semua Pass. Perubahan pada test case membatalkan approval. MCP bisa menulis test case (`type: "test"`), tidak bisa approve.

Link PO hilang? Reset lalu klaim ulang:

```bash
sqlite3 data/pandora.db "UPDATE projects SET po_token=NULL, po_name=NULL, approved_at=NULL WHERE token='<token>'"
```

## Keterbatasan MVP

- Konflik edit: yang terakhir menang. Sel yang sedang Anda edit tidak ditimpa polling; sel yang tidak Anda ubah tidak pernah ditulis ulang. Perubahan orang lain muncul lewat polling tiap 10 detik (bukan realtime). Polling berhenti saat tab tersembunyi.
- Simpan otomatis ~0,8 detik setelah berhenti mengetik. Bila server tidak bisa dihubungi, teks tetap di layar, sel ditandai merah, dan dicoba lagi tiap 5 detik. Menutup tab dengan perubahan belum tersimpan memunculkan peringatan browser.
- Nomor `No` selalu berurutan 1..N sesuai urutan baris (dinomori ulang di server setelah urut ulang atau hapus).
- **PDF dan teks non-Latin**: PDF memakai font Noto Sans (disertakan di `backend/fonts/`, lisensi OFL) untuk Latin, Latin-extended, Yunani, Cyrillic, dan Vietnam. Karakter lain (CJK, Arab, emoji) **tidak tampil di PDF dan diganti `?`**; karakter kontrol dibuang. Tampilan di web tidak terpengaruh. Dukungan penuh ditunda.
- PDF memuat png/jpg/webp/gif (GIF animasi: frame pertama), dikecilkan ke sisi panjang 1600 px.
- Thumbnail dibuat di server saat upload (sharp). Upload gambar yang header-nya valid tapi isinya rusak ditolak (415).
- Belum ada: login, link read-only, realtime, anotasi, kolom QA Tester, import Excel (fase 2). Layar ponsel belum dioptimalkan.

## Operasional

Server berjalan sebagai LaunchAgent macOS `com.pandora.app` (hidup lagi setelah login/restart, restart otomatis bila crash) dan dilayani lewat Cloudflare Tunnel di `https://pandora.example.com` (origin `http://localhost:3000`).

**Pasang / pasang ulang service** (hentikan server manual di :3000 dulu):

```bash
deploy/install-launchd.sh
```

Konfigurasi service ada di `deploy/com.pandora.app.plist` (`HOST=127.0.0.1`, `PORT=3000`, `DATA_DIR`, `RATE_LIMIT_IP_HEADER=cf-connecting-ip`; `TRUST_PROXY` sengaja tidak diisi). Path diisi otomatis oleh skrip; bila repo dipindah, jalankan skrip di atas lagi.

| Aksi | Perintah |
|---|---|
| Start / restart | `launchctl kickstart -k gui/$(id -u)/com.pandora.app` |
| Stop (dan jangan hidup lagi) | `launchctl bootout gui/$(id -u)/com.pandora.app` |
| Start lagi setelah bootout | `deploy/install-launchd.sh` |
| Status | `launchctl print gui/$(id -u)/com.pandora.app \| head` atau `curl localhost:3000/healthz` |
| Log | `~/Library/Logs/pandora/pandora.log` |

Setelah mengubah kode: `npm run build` (frontend) lalu restart service. Perubahan backend butuh restart; perubahan frontend saja cukup `npm run build`.

**Data** ada di `DATA_DIR` (default `<repo>/data`): `pandora.db` (+ `-wal`, `-shm`) dan `uploads/`. Jangan dihapus atau di-expose.

**Backup**

```bash
deploy/backup.sh                 # ke ~/PANDORA-backups/pandora-<timestamp>/ (aman saat server jalan)
deploy/backup.sh /Volumes/Disk   # folder tujuan lain
```

Skrip memakai `sqlite3 .backup` untuk database (konsisten walau server sedang menulis) dan menyalin `uploads/`. Alternatif manual: hentikan service lalu salin seluruh folder `data/`. Tidak ada jadwal otomatis; jalankan manual atau pasang jadwal sendiri. **Restore:** hentikan service, ganti isi `data/` dengan isi backup, start lagi.

**Peringatan keamanan:** siapa pun yang punya link project (`/p/<token>`) bisa melihat, mengedit, dan **menghapus** project beserta screenshot-nya, tanpa login. Perlakukan link seperti kata sandi, jangan dibagikan di tempat publik. Tidak ada daftar project publik; token acak 22 karakter. Backup berkala sangat disarankan.

**Rate limit di belakang tunnel:** `RATE_LIMIT_IP_HEADER=cf-connecting-ip` hanya aman bila server hanya bisa dicapai lewat tunnel (`HOST=127.0.0.1`). Jangan buka port 3000 ke jaringan bila header ini diisi.
