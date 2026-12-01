# Kuatal - Keungan Digital | KKN 41 UNPAND

## Setup Supabase
1. Buat project di https://supabase.com.
2. Buka SQL Editor, tempel seluruh isi `supabase/schema.sql`, lalu klik Run.
3. Buka Project Settings > API, salin Project URL dan anon/publishable key.
4. Isi kedua nilai tersebut pada bagian atas `app.js`.
5. Jangan pernah memasukkan `service_role` key ke browser atau repository.

## GitHub Pages
Repository menggunakan branch `main` dan file `index.html` pada root.
Buka Settings > Pages > Build and deployment, pilih Deploy from a branch,
pilih branch `main` dan folder `/(root)`, lalu Save.

## Fitur MVP
- Registrasi dan login email/password dengan Supabase Auth.
- Organisasi dengan peran owner/admin/staff/viewer di database.
- Bagan akun, jurnal umum, buku besar, dan neraca saldo.
- Data organisasi dipisahkan dengan Row Level Security (RLS).

## Batasan penting
Versi awal memerlukan internet. Sinkronisasi offline belum dibuat.
Pengecekan keseimbangan jurnal saat ini dilakukan di browser, bukan transaksi
database atomik. Belum tersedia audit log, persetujuan transaksi, tutup periode,
ekspor PDF/Excel, dan manajemen anggota melalui antarmuka.
Uji dengan data contoh terlebih dahulu; jangan masukkan data keuangan sensitif
atau data riil sebelum keamanan dan proses akuntansi diaudit.
