# Test Case + approval PO

**Tujuan:** QA (dibantu AI lewat MCP) menulis test case, menjalankannya, dan setelah semua Pass, PO meng-approve hasilnya. Developer melihat lewat link. Berhenti di situ.

**Pendekatan** (dipilih user: 2)
1. Isi nama saja: cepat, tanpa bukti.
2. **Link khusus PO** (dipilih): tanpa login, tombol Approve hanya ada di link rahasia PO.
3. Login + role: kebesaran untuk saat ini.

**Perilaku**
- Tab Bug List dan Test Case dalam satu project. Hasil test: Untested / Pass / Fail.
- Link PO dibuat sekali (PO harus klik duluan). Hilang = reset manual di server.
- Satu Approve untuk seluruh daftar, hanya bila semua Pass dan tidak kosong.
- Approval batal bila test case ditambah, diubah, dihapus, atau screenshotnya berubah.
- MCP bisa menulis test case, tidak bisa approve.

**Keputusan builder:** `items.type` (bug|test), bukan tabel baru. `projects.test_rev` mencegah PO approve daftar yang sudah berubah sejak dilihat.

**Bukan bagian ini:** login, riwayat approval, approval per baris.
