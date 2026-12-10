# Brief setup tunnel PANDORA (untuk Spartan)

Tujuan: aplikasi PANDORA berjalan di komputer ini dan bisa dibuka lewat URL publik berbasis tunnel.

## Yang akan disediakan developer
- Satu proses Node (Fastify) di satu port, default 3000. Port yang sama menyajikan API (/api, /p/...) dan FE hasil build.
- Perintah start: `npm run start` dari folder PANDORA/backend (akan dikonfirmasi saat build selesai).
- Health check: GET /healthz -> 200.
- Variabel env: PORT (3000), DATA_DIR (default ../data), PUBLIC_BASE_URL (URL tunnel, dipakai untuk link yang dibagikan dan MCP).

## Yang diminta dari Spartan
1. Jalankan app sebagai proses latar yang hidup lagi setelah restart (launchd atau setara).
2. Buat tunnel ke localhost:PORT dengan URL stabil bila memungkinkan (Cloudflare Tunnel bernama atau setara). Beri tahu URL final.
3. Pastikan upload sampai 10 MB tidak diblok oleh tunnel/proxy.
4. Folder data/ (pandora.db + uploads/) harus persisten dan masuk backup.
5. Set PUBLIC_BASE_URL ke URL tunnel, lalu uji: buat project, upload screenshot, buka link dari perangkat lain, export PDF.

## Perhatian
- Siapa pun dengan link project bisa mengedit dan menghapus. Jangan buka daftar direktori atau expose folder data/ langsung.
- Tidak perlu login/akses akun apa pun dari aplikasi ini.

## Hasil yang diharapkan
URL publik yang berfungsi, cara start/stop/restart, lokasi log, dan lokasi backup data.
