# Kuatal — Buku Kas Organisasi

Aplikasi web sederhana untuk pencatatan keuangan organisasi masyarakat.

## Fitur
- Daftar dan masuk menggunakan Supabase Auth.
- Membuat organisasi dan memisahkan data berdasarkan organisasi (RLS).
- Mencatat pemasukan dan pengeluaran dengan kategori dan bukti transaksi.
- Transaksi baru berstatus menunggu persetujuan.
- Ketua/pengurus (owner/admin) dapat menyetujui atau menolak transaksi.
- Saldo dan laporan hanya menghitung transaksi yang disetujui.
- Riwayat audit otomatis untuk pencatatan, perubahan status, dan lampiran bukti.
- Unduh laporan transaksi disetujui ke CSV.
- Tampilan responsif untuk laptop dan ponsel.

## Menyiapkan database Supabase
1. Buka Supabase project Kuatal dan masuk ke SQL Editor.
2. Jalankan `supabase/schema.sql` jika database masih kosong.
3. Jalankan `supabase/migrations/20261202_atomic_journal.sql` jika belum pernah dijalankan.
4. Jalankan `supabase/migrations/20261202_cashbook_rebuild.sql`.
5. Pastikan Authentication aktif. Konfirmasi email dapat dinonaktifkan sementara hanya untuk pengujian.
6. Tambahkan URL GitHub Pages Kuatal pada Authentication > URL Configuration sebagai Site URL dan Redirect URL.

## GitHub Pages
Repository memakai branch `main` dan `index.html` di root. Buka Settings > Pages, pilih Deploy from a branch, branch `main`, folder `/(root)`.

## Peran pengguna
- owner: pembuat organisasi; dapat memeriksa transaksi.
- admin: pengurus; dapat memeriksa transaksi.
- staff: dapat mencatat transaksi.
- viewer: hanya dapat melihat transaksi dan laporan.

## Catatan akuntabilitas
- Hanya transaksi berstatus disetujui yang masuk perhitungan saldo/laporan.
- Transaksi tidak menyediakan tombol hapus. Perubahan status dicatat ke audit log.
- Rincian transaksi yang dicatat tidak dapat diedit; koreksi perlu prosedur terpisah.
- Bukti transaksi disimpan di bucket privat; tautan akses sementara dibuat saat dibuka.
- Belum tersedia saldo awal, manajemen anggota/invitasi, tutup buku, dan ekspor PDF/Excel.
- Uji alur dengan akun dan data percobaan sebelum digunakan untuk keuangan riil. Lakukan backup dan audit keamanan secara berkala.
