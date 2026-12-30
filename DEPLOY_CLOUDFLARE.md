# Panduan Deploy Manual ke GitHub, Cloudflare Workers & D1

Aplikasi **Sistem Monitoring CCTV Armada PO TAM** sudah disesuaikan agar berjalan di **Cloudflare Workers (Full-Stack: Frontend React SPA + Backend Express API)** dengan database **Cloudflare D1** (serta dukungan opsional **Cloudflare R2** untuk file video/PDF), **tanpa merusak mode lokal Node.js + MySQL (Laragon)**.

---

## Ringkasan Perubahan Penting
- **Prisma D1 Schema**: [backend/prisma/schema.d1.prisma](backend/prisma/schema.d1.prisma) (SQLite) dan migrasi SQL siap pakai di [backend/d1-migrations/0001_init.sql](backend/d1-migrations/0001_init.sql) serta seed di [backend/d1-migrations/seed.sql](backend/d1-migrations/seed.sql).
- **Worker Entrypoint**: [backend/src/worker.ts](backend/src/worker.ts) menggunakan `httpServerHandler` dari `cloudflare:node` + `AsyncLocalStorage` per-request untuk binding D1/R2/Secrets.
- **Konfigurasi Wrangler**: [wrangler.jsonc](wrangler.jsonc) menggabungkan Static Assets (`frontend/dist`) dan API (`/api/*`) di **1 domain Worker**.
- **PDF Engine Pure JS**: [backend/src/utils/pdfReport.ts](backend/src/utils/pdfReport.ts) sudah memakai `pdf-lib` (kompatibel 100% di Workers tanpa filesystem).
- **Password & Rate Limit**: Hashing baru memakai Web Crypto PBKDF2-SHA256 (`<1ms` CPU di Workers Free) dengan fallback verifikasi `bcryptjs` untuk akun lama; rate limiter tanpa `setInterval`.
- **Storage Fleksibel**: Otomatis memakai **Cloudflare R2** bila binding `BUCKET` aktif, **Local Disk** saat berjalan di Node.js lokal, dan menampilkan pesan error ramah (HTTP 503) bila upload file dicoba di Workers sebelum R2 diaktifkan.

---

## 1. Push Project ke GitHub

Pastikan file `.env` tidak ikut ter-push (sudah terlindungi oleh `.gitignore`). Jalankan dari root folder `c:\laragon\www\cctvcontrol`:

```bash
git init
git add .
git status   # pastikan .env, node_modules/, dist/, dan backend/storage/ TIDAK muncul
git commit -m "Prepare PO TAM CCTV Monitoring for Cloudflare Workers + D1"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<NAMA_REPO>.git
git push -u origin main
```

---

## 2. Buat Database Cloudflare D1

1. Buka **Cloudflare Dashboard → Storage & Databases → D1 SQL Database → Create**.
2. Beri nama database: `tam-cctv-monitoring-db`.
3. Salin **Database ID** yang muncul.
4. Buka [wrangler.jsonc](wrangler.jsonc), lalu ganti:
   ```jsonc
   "database_id": "REPLACE_WITH_YOUR_D1_DATABASE_ID"
   ```
   dengan Database ID asli milik Anda.
5. Commit & push perubahan `wrangler.jsonc` ke GitHub (atau lanjut deploy lewat CLI).

---

## 3. Jalankan Migrasi Tabel & Seed Data ke D1

Anda bisa memilih salah satu cara berikut:

### Cara A — Lewat CLI Wrangler (disarankan)
```bash
npx wrangler login
npm run cf:d1:migrate:remote
npm run cf:d1:seed:remote
```

### Cara B — Lewat Cloudflare Dashboard (D1 Console)
1. Buka database `tam-cctv-monitoring-db` → tab **Console**.
2. Salin & jalankan seluruh isi file `backend/d1-migrations/0001_init.sql`.
3. Salin & jalankan seluruh isi file `backend/d1-migrations/seed.sql`.

**Akun login default setelah seed (password semua akun: `Tam@2026!`)**:
- `superadmin` (Super Admin)
- `admin` (Admin Operasional)
- `operator` (Operator Monitoring CCTV)
- `supervisor` (PIC / Supervisor)

> Segera ganti password default setelah login pertama di produksi!

---

## 4. Deploy ke Cloudflare Workers

### Cara A — Otomatis dari GitHub (Workers Builds)
1. Buka **Cloudflare Dashboard → Workers & Pages → Create → Import a repository**.
2. Pilih repository GitHub Anda.
3. Isi konfigurasi build:
   - **Build command**:
     ```bash
     npm install && npm run install:all && npm run build:cf
     ```
   - **Deploy command**:
     ```bash
     npx wrangler deploy
     ```
4. Klik **Deploy**.

### Cara B — Manual dari Terminal Lokal
```bash
npm install
npm run install:all
npm run cf:deploy
```

---

## 5. Wajib: Set Secret `JWT_SECRET`

Jangan pernah menaruh `JWT_SECRET` di `wrangler.jsonc` atau GitHub. Set lewat salah satu cara:

- **Dashboard**: Workers → `tam-cctv-monitoring` → **Settings → Variables and Secrets → Add** → Type: **Secret** → Name: `JWT_SECRET` → Value: string acak panjang (minimal 32 karakter).
- **Atau lewat CLI**:
  ```bash
  npx wrangler secret put JWT_SECRET
  ```

---

## 6. (Opsional) Aktifkan Cloudflare R2 untuk Upload Video & PDF

Tanpa R2, seluruh modul operasional (Dashboard, Data Armada, Katalog Kelas, Report Penumpang AKDP/AKAP, Maintenance CCTV, Rekap Pelanggaran, Okupansi, Share Link Okupansi, Export Excel/CSV/PDF) berjalan penuh di D1.

Jika ingin mengaktifkan upload file video/PDF/foto bukti CCTV di Cloudflare:
1. Buka **Cloudflare Dashboard → R2 Object Storage → Create bucket** → nama: `tam-cctv-storage`.
2. Buka komentar blok `r2_buckets` di [wrangler.jsonc](wrangler.jsonc):
   ```jsonc
   "r2_buckets": [
     {
       "binding": "BUCKET",
       "bucket_name": "tam-cctv-storage"
     }
   ],
   ```
3. Redeploy (`npm run cf:deploy` atau push ke GitHub).

---

## 7. Catatan Mode Lokal (Laragon MySQL)

Jika Anda ingin kembali menjalankan backend lokal menggunakan **MySQL Laragon** setelah menjalankan `npm run build:cf` (yang meng-generate Prisma client untuk D1):

```bash
npm run prisma:generate:mysql
```

Dan setiap kali akan deploy / uji ke Cloudflare D1:

```bash
npm run prisma:generate:d1
```

Untuk menguji aplikasi lengkap secara lokal menggunakan D1 lokal sebelum deploy:

```bash
npm run cf:d1:migrate:local
npm run cf:d1:seed:local
npm run build:cf
npm run cf:dev
```
