# SISTEM MONITORING CCTV ARMADA PO TAM
**PT. Tunas Antarnusa Muda (PO TAM)**

Aplikasi web full-stack terintegrasi untuk pengawasan operasional armada bus **AKDP** dan **AKAP**, meliputi pencocokan penumpang (Loket vs Manifest vs CCTV), pengelolaan kerusakan CCTV, rekap pelanggaran & timeline tindak lanjut, penyimpanan video rekaman besar (resumable chunked upload) dengan **Public Share tanpa login**, serta **Laporan Okupansi** bulanan otomatis.

---

## Arsitektur & Struktur Proyek

```text
c:\laragon\www\cctvcontrol\
├── backend/                  # Node.js + Express + TypeScript + Prisma ORM (MySQL)
│   ├── prisma/
│   │   ├── schema.prisma     # 28 model relasional MySQL + index + soft delete
│   │   ├── migrations/       # Migration SQL MySQL siap deploy
│   │   └── seed.ts           # Seed data awal simulasi + RBAC + sample file
│   ├── src/
│   │   ├── config/           # env, prisma, storage adapter (LocalDisk + chunking)
│   │   ├── middleware/       # JWT auth, RBAC, Zod validator, rate limit, error
│   │   ├── modules/          # 12 REST API routers terpisah
│   │   ├── utils/            # passengerCalc, codeGenerator, audit, notification
│   │   └── tests/            # Vitest unit & security boundary tests
│   └── .env.example
├── frontend/                 # Vite + React 19 + TypeScript + Tailwind CSS
│   └── src/
│       ├── components/       # UI components (PO TAM theme), DataTable, Badges
│       ├── layouts/          # DashboardLayout (collapsible sidebar) & PublicLayout
│       ├── modules/          # 11 modul operasional + PublicBuktiPage
│       ├── hooks/            # useAuth, useChunkedUpload (5MB resumable)
│       ├── services/         # Axios client + error & download helpers
│       └── utils/            # format, passengerCalc
├── API_DOCS.md               # Dokumentasi lengkap REST API
└── .env.example
```

---

## Persiapan & Instalasi Lokal (Laragon / MySQL 8)

### 1. Buat Database MySQL
Buka HeidiSQL / phpMyAdmin / MySQL CLI di Laragon, lalu jalankan:
```sql
CREATE DATABASE tam_cctv_monitoring CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 2. Konfigurasi `.env` Backend
Edit `backend/.env` (disalin dari `backend/.env.example`) dan sesuaikan `DATABASE_URL` dengan kredensial MySQL Anda:
```env
DATABASE_URL="mysql://root:PASSWORD_MYSQL_ANDA@localhost:3306/tam_cctv_monitoring"
JWT_SECRET="ganti-dengan-string-acak-minimal-32-karakter"
CORS_ORIGIN="http://localhost:5173"
PUBLIC_APP_URL="http://localhost:5173"
```

### 3. Jalankan Migrasi & Seed Data Awal
> **Catatan Windows PowerShell:** Jika `npm` / `npx` diblokir Execution Policy, gunakan `npm.cmd` dan `npx.cmd`.

```powershell
cd backend
npm.cmd install
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run prisma:seed
```

### 4. Jalankan Aplikasi (Mode Pengembangan)
Buka dua terminal:

**Terminal 1 — Backend API (`http://localhost:4000`):**
```powershell
cd backend
npm.cmd run dev
```

**Terminal 2 — Frontend Web (`http://localhost:5173`):**
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Akses aplikasi di browser: **`http://localhost:5173`**

---

## Akun Login Simulasi (Hasil Seed)

| Role | Username | Password |
|---|---|---|
| Super Admin | `superadmin` | `Tam@2026!` |
| Admin Operasional | `admin` | `Tam@2026!` |
| Operator Monitoring | `operator` | `Tam@2026!` |
| PIC / Supervisor | `supervisor` | `Tam@2026!` |

Contoh tautan **Public Share Bukti CCTV** (tanpa login):
- `http://localhost:5173/bukti/tam-demo-akdp-8fK92mXaPq7` (Download diizinkan)
- `http://localhost:5173/bukti/tam-demo-akap-3xL77nVbRt9` (Hanya lihat)

> **Catatan Data Simulasi:** Seluruh nama armada tambahan, sopir, dan angka report dalam `seed.ts` adalah **data simulasi** agar seluruh modul, grafik, dan alur antarmodul langsung dapat diuji. Untuk produksi, ganti atau impor data resmi melalui **Import Excel** pada Master Armada.

---

## Hubungan Antarmodul Utama

1. **Master Armada (AKDP / AKAP)** → Menjadi sumber dropdown otomatis pada Report Penumpang, Maintenance CCTV, Rekap Pelanggaran, Bukti CCTV, dan Laporan Okupansi. Katalog Kelas (`SERI A`, `SERI B`, `SERI F`, `SERI H`) hanya berlaku untuk armada **AKAP**.
2. **Report Penumpang** → Menghitung otomatis `CCTV - Manifest`, `Manifest - Loket`, dan `CCTV - Loket` per titik dan total (titik `Transit` tidak dihitung ganda). Jika `CCTV > Manifest`, tampil peringatan: *"INDIKASI PENUMPANG TIDAK TERCATAT DALAM MANIFEST."*
3. **Eskalasi Pelanggaran** → Tombol **`Buat Rekap Pelanggaran`** di setiap baris Report Penumpang mengisi otomatis data perjalanan ke Rekap Pelanggaran (dilengkapi proteksi anti-duplikat).
4. **Maintenance CCTV** → Hanya menampilkan armada yang memiliki laporan kerusakan aktif (belum diarsipkan). Penyelesaian (`Complete`) wajib melalui konfirmasi *"Apakah CCTV sudah diperiksa dan dipastikan normal?"* sebelum dapat diarsipkan ke Riwayat Maintenance.
5. **Bukti CCTV & Public Share** → Mendukung chunked resumable upload 5 MB untuk video besar (MP4/MOV/WebM), validasi magic bytes, streaming HTTP Range `206`, serta tautan publik terisolasi tanpa login dengan fitur expiry, toggle download, revoke/reactivate, dan log akses.
6. **Laporan Okupansi** → 100% teragregasi otomatis dari Report Penumpang (tanpa input ulang), lengkap dengan ekspor **Excel (.xlsx)**, **CSV**, **PDF**, dan **Print** berheader resmi `PT. TUNAS ANTARNUSA MUDA`.

---

## Build Produksi & Deployment

```powershell
# Build Backend
cd backend
npm.cmd run build
# Jalankan di server produksi:
npm.cmd start

# Build Frontend
cd frontend
npm.cmd run build
# Hasil static siap dilayani Nginx / Caddy / Apache dari folder frontend/dist/
```

Saran konfigurasi reverse proxy produksi (Nginx):
- Arahkan `/api/*` ke `http://127.0.0.1:4000` (set `client_max_body_size 25M;` untuk upload chunk 5 MB).
- Arahkan route lainnya (`/` dan `/bukti/:token`) ke `frontend/dist/index.html` (SPA fallback).
- Aktifkan HTTPS, set `COOKIE_SECURE=true`, dan ganti `JWT_SECRET` dengan secret acak kuat.

---

## Pengujian Otomatis

```powershell
cd backend
npm.cmd run typecheck
npm.cmd run build
npm.cmd test

cd ..\frontend
npm.cmd run typecheck
npm.cmd run build
```
