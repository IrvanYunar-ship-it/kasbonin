# AGENTS.md — Kasbonin (Kelompok 2 RPL)

Panduan resmi untuk AI coding agent dan kontributor saat mengembangkan proyek **Kasbonin**.

---

## 1. Ringkasan Proyek
- **Aplikasi:** PWA pencatatan utang/kas warung berarsitektur *offline-first*.
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + `vite-plugin-pwa` (Workbox).
- **Penyimpanan Lokal:** IndexedDB melalui Dexie.js (`src/db/localDb.ts`) dan `SyncManager` (`src/services/syncManager.ts`).
- **Backend API:** Vercel Functions (`api/*.ts`, Web Standard `fetch` handler) dengan `zod`, `bcryptjs`, dan `jose` (JWT `HttpOnly` cookie).
- **Database Cloud:** Firebase Cloud Firestore (Spark Plan) diakses **eksklusif** dari sisi server via `firebase-admin`.

---

## 2. Dokumen Sumber Kebenaran (*Source of Truth*)
Rujuk dokumen berikut **sesuai kebutuhan tugas saja** (tidak perlu membaca semua dokumen jika tidak relevan):
1. `docs/tech-stack.md` — Arsitektur sistem, skema Firestore, alur *offline-first*, dan panduan deploy.
2. `docs/struktur-modular.md` — Struktur folder lengkap, pemetaan 12 wireframe ke modul fitur, dan pembagian kerja tim.
3. `docs/UI/design-system.md` — Gaya visual Butter & Matcha (tema `light` & `dark`), hukum UX, dan aturan *micro-UX*.
4. `docs/task.md` — Backlog fitur dan status progres proyek saat ini.

---

## 3. Aturan Arsitektur & Ketergantungan (Wajib)
1. **Modular Berbasis Fitur:** Bangun UI per layar/domain di `src/features/<fitur>/` (`admin`, `auth`, `pelanggan`, `transaksi`, `nota`, `rekap`, `settings`). Jangan menumpuk implementasi layar di `src/App.tsx`; `App.tsx` hanya bertindak sebagai *shell* & orchestrator navigasi.
2. **Batas *Import* Frontend:**
   - `src/features/<fitur>/` boleh mengimpor dari `src/components/`, `src/hooks/`, `src/services/`, `src/db/`, `src/types/`, dan `src/styles/`.
   - Antar modul di `src/features/` hanya boleh berkomunikasi melalui barrel `index.ts` publik fitur tujuan (dilarang mengimpor file internal fitur lain secara langsung).
   - `src/services/`, `src/db/`, dan `src/types/` **dilarang** mengimpor dari `src/features/`, `src/components/`, atau `src/hooks/`.
3. **Keamanan Backend & Firestore:**
   - Frontend **tidak boleh** terhubung langsung ke Firestore (`firestore.rules` dikunci `false`); semua operasi cloud harus melewati `api/` via prefix `/api/*`.
   - `passwordHash` tidak boleh pernah dikirim ke browser, dan `adminWhatsapp` tidak boleh diekspos di endpoint publik (hanya untuk sesi warung aktif).
   - Endpoint di `api/*.ts` hanya berbagi utilitas melalui `api/_lib/` dan tidak boleh mengimpor dari `src/`. Karena `package.json` memakai `"type": "module"`, seluruh *relative import* di dalam `api/` wajib menyertakan ekstensi `.js` (misalnya `'./_lib/auth.js'`).
4. **Wajib *Offline-First*:**
   - Semua mutasi data pelanggan dan transaksi wajib dibungkus melalui layer service terpusat di `src/services/` (membuat ID UUID v4 `crypto.randomUUID()`, menyimpan ke `localDb`, menghitung ulang ringkasan saldo lewat `hitungUlangSaldo()` di `src/services/saldo.ts`, dan mencatat item ke antrean `syncManager.simpanLokal()`), bukan tersebar langsung di komponen UI.

---

## 4. Aturan UI & *Design System*
- Gunakan CSS tokens pada `src/styles/tokens.css` dan dukung penuh tema **Butter & Matcha** dalam 2 mode (`light` sebagai default & `dark`, dengan migrasi nilai legacy `kakeibo-light`/`kakeibo-dark`/`violet-pink`/`berry-velvet`/`warung-segar`/`cotton-candy`). Seluruh komponen di `src/components/ui/` wajib memakai token CSS dari `src/styles/tokens.css` (hindari kode hex *hardcoded*).
- Semua tombol `Simpan` / CTA utama memakai `--brand-grad`.
- Terapkan *double encoding* untuk status transaksi:
  - **Kasbon (`--debt`, Warm Rose-Red):** warna + tanda `+` + ikon arah + label teks (`Belum Lunas` / `+ Kasbon`).
  - **Bayar / Lunas (`--paid`, Soft Emerald):** warna + tanda `-` (pada riwayat pengurangan kasbon) atau `↙` (pada `Uang Masuk` Rekap) + ikon arah + label teks (`✓ Lunas` / `- Bayar`).
- **Copywriting Netral, Anti-AI-Slop & Pola Konfirmasi 3 Level:**
  - Gunakan placeholder dan data contoh netral (hindari prefix `"Contoh:"` dan nama fiktif klise).
  - Hindari nama vendor/paket backend di teks UI (misalnya `Firebase`, `Spark Plan`, `Cloud Firestore`) agar tampilan tetap netral saat infrastruktur berubah.
  - Hindari deskripsi redundan, jargon teknis (`kompres`, `80 KB`, `storage`), serta campur bahasa Inggris–Indonesia (pakai `Terang`/`Gelap`, `ubah`, `Minggu`, `atur ulang kata sandi`, `Pemakaian`).
  - Terapkan konfirmasi 3 level: Toast singkat untuk aksi aman, Undo Toast `Urungkan` (~5 detik) untuk hapus 1 transaksi, serta dialog spesifik (dan *Guarded Delete* dengan total sisa kasbon + checkbox persetujuan saat menghapus pelanggan `Belum Lunas`).
- Seluruh nominal Rupiah dan tanggal wajib menggunakan kelas `.tabular` (`tabular-nums`) dan diformat lewat `formatRupiah()` di `src/services/saldo.ts`.
- Desain menerapkan **Dual Layout** tanpa bingkai mockup HP palsu (*Dynamic Island* / jam `09:41`): PWA Warung responsif *mobile-first* via `AppShell` (kanvas `max-w-[390px]` pada desktop dan *full-width* pada layar HP, CTA utama di *fixed bottom bar*), serta Panel Admin responsif via `AdminShell` (1 kolom di HP & `max-w-[1040px]` bersidebar di Desktop), dengan teks antarmuka berbahasa Indonesia yang ramah pemilik warung.

---

## 5. Konvensi Kode & Verifikasi Wajib
- **TypeScript Ketat:** `tsconfig.json` mengaktifkan `strict`, `noUnusedLocals`, dan `noUnusedParameters` (awali parameter yang belum dipakai dengan `_`, misalnya `_req`, `_context`).
- **Penamaan File:**
  - Komponen React: `PascalCase.tsx` (contoh: `PelangganCard.tsx`).
  - Hooks, services, utilitas: `camelCase.ts` (contoh: `useTheme.ts`, `notaPrinter.ts`).
  - Barrel ekspor modul: `index.ts`.
  - Vercel Functions: `kebab-case.ts` (contoh: `auth-register.ts`).
- **Pelacakan Tugas:** Perbarui status checkbox `[x]` di `docs/task.md` setiap kali menyelesaikan suatu item. Jika seluruh task pada suatu fase atau daftar di `docs/task.md` sudah selesai (`[x]`), tawarkan dan minta konfirmasi pengguna sebelum meringkas checklist yang sudah selesai tersebut agar `docs/task.md` tetap ringkas dan hemat token.
- **Konfirmasi Git & Dokumentasi:**
  - Dilarang menjalankan `git commit` atau `git push` secara otomatis; selalu minta konfirmasi pengguna terlebih dahulu dengan menampilkan ringkasan file yang berubah dan usulan pesan commit setelah seluruh verifikasi (`typecheck`, `test`, `build`) lolos.
  - Perbarui `docs/task.md` saat item selesai & terverifikasi. Setiap kali mengubah label UI utama, nama menu, istilah domain, arsitektur, atau struktur folder, periksa keselarasan dokumen `.md` terkait (`docs/tech-stack.md`, `docs/struktur-modular.md`, `docs/UI/design-system.md`) sebelum commit dan beri tahu pengguna jika ada baris yang perlu disamakan (termasuk catatan jika `docs/` masuk `.gitignore`).
- **Verifikasi & Unit Test Wajib:** Perubahan atau penambahan logika di `src/services/` atau `api/` wajib disertai unit test Vitest yang relevan. Setelah setiap perubahan kode, pastikan ketiga perintah berikut lolos tanpa error:
  ```bash
  npm run typecheck
  npm run test
  npm run build
  ```

---

## 6. Penggunaan Plugin & Konektor (Anti-AI-Slop)
Gunakan plugin/konektor yang terpasang berikut secara proaktif bila relevan (jika akun belum terhubung atau tidak tersedia, beri tahu pengguna lalu lanjutkan dengan verifikasi standar):
- **Referensi API Terbaru (`Context7`):** Cek dokumentasi versi terbaru saat menyentuh API `React 19`, `Tailwind CSS v4`, `Dexie`, `vite-plugin-pwa`, `jose`, `zod`, atau `firebase-admin` agar tidak memakai pola usang.
- **Desain & Audit UI/UX (`Subframe`, `Stitch`, `Chrome DevTools`[opsional], `Figma` [opsional]):**
  - Gunakan `Subframe` untuk mencari inspirasi pola layar/komponen nyata dan mengelola tema/token saat merombak UI agar tidak generik, tetap mengikuti token `src/styles/tokens.css` dan `docs/UI/design-system.md`.
  - Gunakan `Stitch` (`design-critique` / `code-to-design`) untuk mengevaluasi hierarki visual, keterbacaan nominal, dan alur pengguna.
  - Gunakan `Chrome DevTools` untuk verifikasi langsung di browser pada ukuran mobile (`390px`) dan desktop (`1040px`), aksesibilitas (*tap target*, kontras `--debt`/`--paid`), serta memastikan bebas error console/network.
  - `Figma` bersifat **opsional** — hanya digunakan bila diperlukan pembuatan/sinkronisasi mockup desain formal (karena verifikasi tampilan utama sudah memakai preview HTML langsung).
- **Review Kode & Keamanan (`CodeRabbit`):** Jalankan review `CodeRabbit` sebelum commit atau PR besar untuk mengecek kualitas kode, batas impor modul, serta keamanan (`passwordHash`, `adminWhatsapp`, dan aturan Firestore).
