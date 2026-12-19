# Kasbonin

Aplikasi PWA untuk mencatat kasbon warung yang tetap bisa digunakan saat tidak ada koneksi internet. Semua catatan disimpan lebih dulu di perangkat (IndexedDB), lalu tersinkronisasi otomatis ke cloud saat kembali online.

Dibuat untuk tugas mata kuliah Rekayasa Perangkat Lunak (RPL) — Kelompok 2.

## Fitur Inti

- **Catat & bayar kasbon**: Input rincian barang atau total langsung, bayar cicilan, hingga pelunasan penuh.
- **Data pelanggan**: Pencarian, filter status (Lunas / Belum Lunas), pengurutan, serta konfirmasi aman saat menghapus pelanggan yang masih memiliki tanggungan.
- **Nota & rekap mingguan**: Salin teks struk atau unduh sebagai PDF untuk dikirim ke WhatsApp, dilengkapi rekap kas masuk dan keluar mingguan.
- **Offline-first & PWA**: Dapat dipasang di perangkat, berjalan tanpa internet, serta mendukung tema **Light** dan **Dark**.
- **Akun warung & Panel Admin**: Pendaftaran warung dengan persetujuan Admin serta pemantauan akun & kuota penyimpanan.

## Tech Stack

React 19, TypeScript, Vite, Tailwind CSS v4, Dexie.js (IndexedDB), `vite-plugin-pwa`, Vercel Functions (`api/`), dan Firebase Firestore (`firebase-admin`).

## Menjalankan Secara Lokal

Membutuhkan **Node.js >= 20**.

1. Pasang dependensi:
   ```bash
   npm install
   ```

2. Salin `.env.example` menjadi `.env` (diperlukan untuk menjalankan API lokal):
   ```bash
   cp .env.example .env
   ```
   Isi `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, dan `JWT_SECRET` (minimal 32 karakter).

3. Jalankan server pengembangan:
   ```bash
   # Frontend saja
   npm run dev

   # Full-stack (frontend + /api/*)
   npx vercel dev
   ```

## Catatan Deploy

- **Firebase**: Buat project Spark Plan, deploy `firestore.rules` (`firebase deploy --only firestore:rules`), lalu buat service account untuk kredensial di `.env`.
- **Vercel**: Hubungkan repositori dengan preset Vite dan tambahkan 4 environment variable dari `.env.example` pada dashboard Vercel.

## Kelompok 2 RPL

1. Muh. Irvan
2. Andi Alfajri Ramadhan
3. Dwi Andika Saputra
4. Muh. Alfiyansah
5. Ratnawati
6. Yuliani Rusdin
7. Nur Ilmi
