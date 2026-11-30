# HealthyGo – Supabase + GitHub Pages

Panduan lengkap langkah demi langkah ada di dokumen "Panduan HealthyGo: Supabase sampai Hosting GitHub". Ringkasnya:

| Folder / file | Isi | Upload ke GitHub? |
|---|---|---|
| `web/` | Aplikasi (HTML/CSS/JS, logo) | **Ya**, isinya saja (index.html di root repo) |
| `supabase/SETUP-LENGKAP.sql` | Satu file: hapus yang lama, buat tabel + aturan akses, isi data awal, buat akun admin | **Jangan** (berisi data bisnis) |
| `supabase/01-skema-dan-akses.sql` | Memperbarui tabel & aturan akses nanti, tanpa menghapus data | Tidak |
| `supabase/buat-admin-tambahan.sql` | Admin kedua / reset password admin | Tidak |
| `apps-script/SheetsProxy.gs` | Baca master item dari Google Sheet (opsional, hanya membaca) | Tidak |

Login: **username + password** (tanpa email asli, tanpa Google). Akun dibuat administrator di menu Users. Batch diatur di Settings › Master Batch.

1. Supabase › New project (region Singapore). Catat Project URL + Publishable key.
   Authentication › Sign In / Providers › matikan **Allow new users to sign up**.
2. Buka `SETUP-LENGKAP.sql`, ganti `USERNAME_ADMIN` dan `PASSWORD_ADMIN` di BAGIAN 4, lalu Run seluruh isinya di SQL Editor.
   PERHATIAN: file ini menghapus semua tabel & akun HealthyGo lama. Jalankan sekali saja di awal.
3. Isi `web/js/config.js` (supabaseUrl, supabaseKey). Uji: `cd web && python -m http.server 8080`, login dengan username admin.
4. GitHub › New repository (Public) › upload isi `web/` › Settings › Pages › Deploy from a branch › main / (root).
5. (Opsional) Sinkron master item dari Google Sheet: deploy `SheetsProxy.gs` sebagai Web App, isi `sheetsProxyUrl`.

Tabel utama: `purchases` (pembelian, satu baris per item), `payments`, `stock_counts`, `cost_recaps`, `items` (master item),
`vendors`, `branches`, `roles`, `users` (username), `chart_of_accounts`, `doc_counters`, `app_settings`.

Keamanan: publishable key boleh publik. Jangan pernah menaruh secret key / service_role di `config.js`.
Semua pembatasan role & branch ditegakkan di database (RLS), bukan hanya di tampilan.


## Tahap 2: Regular Order & Bulk Order

- **Regular Order**: Dashboard, Purchase, Purchase Detail, Payment, Stock Awal, Stock Akhir, Cost Recap. Item = master item selain kategori Packaging dan Asset. Satu PO dibayar sekali.
- **Bulk Order**: Dashboard, Purchase, Purchase Detail, Payment, Update Stock. Saat membuat PO pilih **Tipe order**: Bahan Baku (kategori selain Packaging/Asset), Packaging, atau Asset. PO boleh dibayar bertahap; status Belum lunas sampai total pembayaran = nilai PO.
- **Payment**: dibuka dari tombol Bayar pada PO. Hanya nominal dan keterangan yang bisa diubah.
- **Nomor dokumen**: PO26110001 dan PAY26110001 (PO/PAY + tahun 2 digit + bulan + urutan 4 digit, mulai dari 0001 tiap bulan).
- **Stock Akhir** hanya untuk batch berjalan. Stock Awal, Purchase, dan Payment Regular Order: 2 batch sebelumnya s.d. 2 batch sesudah batch berjalan. Pembayaran Bulk Order tidak dibatasi batch.
- Hak akses Regular Order dan Bulk Order diatur terpisah di Settings › Akses per Role.
- Project lama: jalankan ulang `supabase/01-skema-dan-akses.sql` (menambah kolom order_kind/order_type dan hak akses Bulk Order; data lama tidak terhapus).

## Menu bertingkat & Laporan

- Sidebar berisi menu utama **Regular Order**, **Bulk Order**, **Administrator**; klik untuk membuka/menutup sub menu.
- **Administrator › Laporan**: pilih menu (Regular Order / Bulk Order: Purchase, Payment, Purchase Details; Administrator: User), branch, dan tanggal (kosong = semua periode), lalu **Download Excel** (.xlsx). Laporan User selalu berisi semua akun.
- Akses Laporan diatur di Settings › Akses per Role (baris Laporan). Laporan User hanya untuk Administrator.
- Form bayar: **Tanggal payment** bisa diubah Finance; nomor PAY mengikuti bulan tanggal payment.
- Tabel daftar & detail dibagi per halaman (50 baris).
- Project lama: jalankan ulang `supabase/01-skema-dan-akses.sql` (menambah kolom hak akses Laporan).

## Main Dashboard & akses laporan

- **Main Dashboard** (menu paling atas): ringkasan Regular Order + Bulk Order, per branch, dan daftar PO belum dibayar. Akses diatur di baris Main Dashboard (Akses per Role).
- **Akses laporan**: Settings › Akses per Role › tabel *Akses laporan*, centang per menu & sub menu per role (Regular/Bulk: Purchase, Payment, Purchase Details; Administrator: Users). Menu Laporan tampil bila minimal satu dicentang.
- Project lama: jalankan ulang `supabase/01-skema-dan-akses.sql`.

## Tahap 3: PO Warehouse (API Warehouse lewat Supabase)

- Supabase menarik API Warehouse (PR, PO, Inbound) **tiap jam**, 3 bulan terakhir; data tersimpan sejak 1 Jan 2026 (impor awal otomatis bertahap). API key disimpan sebagai secret `WAREHOUSE_API_KEY` di Supabase › Edge Functions › Secrets.
- **Purchase** (Regular & Bulk): tidak ada lagi input PO manual. Buka **PO Warehouse** → klik PO → pada No GR isi **tanggal kedatangan** (+ jenis pembayaran) → **Konfirmasi**. Item GR otomatis tercatat sebagai Purchase pada **batch tujuan PO**. Item Packaging/Asset dan PO branch DC (CK Bumbu) masuk Bulk Order.
- **Status PO**: Open sampai semua item PO punya GR, lalu Closed. PO sebelum 1 Nov 2026 selalu Closed. Filter All/Open/Closed (default Open).
- **Payment**: PO Warehouse → klik PO → bayar **per GR**. Tombol Bayar hanya aktif bila PO sudah Closed.
- Administrator bisa membatalkan konfirmasi GR yang belum dibayar.
- Padanan nama branch API → Master Branch: Settings › Master Branch › Padanan Branch API Warehouse.
- Spreadsheet PO PR GR: pakai `apps-script/SupabaseWarehouse.gs` (membaca dari Supabase, tanpa rate limit).
