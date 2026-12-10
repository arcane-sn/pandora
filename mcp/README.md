# PANDORA MCP server

MCP server (stdio) untuk membaca dan menulis QA list PANDORA. Ia memanggil REST API PANDORA, jadi **server PANDORA harus berjalan** (`npm run start` di root, default http://localhost:3000).

## Environment

| Variabel | Default |
|---|---|
| `PANDORA_BASE_URL` | `http://localhost:3000` |

## Pasang di klien MCP

Pertama `npm install` di root repo PANDORA. Lalu tambahkan (ganti path sesuai lokasi repo):

**Claude Code**

```bash
claude mcp add pandora -e PANDORA_BASE_URL=http://localhost:3000 -- node /path/ke/pandora/mcp/src/index.js
```

**Claude Desktop / klien lain (JSON)**

```json
{
  "mcpServers": {
    "pandora": {
      "command": "node",
      "args": ["/path/ke/pandora/mcp/src/index.js"],
      "env": { "PANDORA_BASE_URL": "http://localhost:3000" }
    }
  }
}
```

Untuk project di host publik (tunnel), ganti `PANDORA_BASE_URL` ke URL tunnel.

## Tools

Parameter `project` menerima **token** atau **link lengkap** (`http://host/p/<token>`). `item_id` adalah `id` dari `list_items`, bukan nomor `no` (`no` = urutan baris 1..N, berubah bila baris diurut ulang atau dihapus).

| Tool | Parameter | Hasil |
|---|---|---|
| `create_project` | `name` | token + link |
| `get_project` | `project` | nama, jumlah item per status |
| `list_items` | `project`, `type?` (`bug`/`test`), `status?` | item beserta daftar screenshot |
| `add_item` | `project`, `type?` (`test` = test case, hasil `untested`/`pass`/`fail`; approve hanya oleh PO di web), `project_name?` (kolom "Project"), `title?`, `description?`, `expected?`, `actual?`, `status?` (`open`/`in_progress`/`done`), `severity?` (`low`/`medium`/`high`) | item baru |
| `update_item` | `project`, `item_id`, field yang diubah | item terbaru |
| `delete_item` | `project`, `item_id` | konfirmasi (ikut menghapus screenshot) |
| `add_screenshot` | `project`, `item_id`, **`file_path`** atau **`data_base64`**, `filename?` | lampiran (png/jpg/webp/gif, maks 10 MB) |
| `export_pdf` | `project`, `type?`, `output_path?` | path file PDF (default folder temp) |

Hasil dari tool muncul langsung di sheet di browser (maks ~10 detik karena polling).

## Test

```bash
npm test -w mcp   # menyalakan backend sementara + MCP lewat stdio, menjalankan alur lengkap
```
