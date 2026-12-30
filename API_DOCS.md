# Dokumentasi REST API — Sistem Monitoring CCTV Armada PO TAM

Base URL lokal: `http://localhost:4000/api`
Autentikasi: `Authorization: Bearer <JWT>` atau cookie `tam_session` (httpOnly).

## 1. Health & Auth
- `GET /health` — Status layanan backend.
- `POST /auth/login` — Body `{ username, password }`. Mengembalikan `{ token, user }`.
- `POST /auth/logout` — Menghapus cookie sesi.
- `GET /auth/me` — Informasi pengguna aktif + daftar permission.
- `PUT /auth/change-password` — Body `{ currentPassword, newPassword }`.

## 2. Dashboard Monitoring
- `GET /dashboard/summary?tahun=2026` — Agregasi langsung 4 blok statistik (Armada, Report Penumpang, Maintenance CCTV, Pelanggaran), 5 grafik, dan 15 aktivitas terbaru.

## 3. Master Trayek & Katalog Kelas AKAP
- `GET /trayek?jenisTrayek=AKDP|AKAP&includeInactive=true`
- `POST /trayek` / `PUT /trayek/:id` / `DELETE /trayek/:id`
- `GET /katalog-kelas?activeOnly=true`
- `GET /katalog-kelas/:id`
- `POST /katalog-kelas` / `PUT /katalog-kelas/:id` / `DELETE /katalog-kelas/:id`

## 4. Master Armada
- `GET /armada?jenisTrayek=AKDP|AKAP&status=&trayekId=&search=&page=1&limit=15&all=false`
- `GET /armada/:id` — Detail armada + riwayat perubahan + jumlah relasi modul.
- `POST /armada` / `PUT /armada/:id` / `DELETE /armada/:id` (soft delete).
- `POST /armada/import` — Multipart `file` (.xlsx/.xls/.csv) + `jenisTrayek`.
- `GET /armada/export?jenisTrayek=AKDP|AKAP` — Unduh `.xlsx`.

## 5. Report Penumpang
- `GET /report-penumpang?jenisTrayek=&bulan=&tahun=&tanggal=&statusReport=&tingkatAnomali=&trayekId=&search=&page=1&limit=15`
- `GET /report-penumpang/:id` — Detail lengkap + titik + riwayat + lampiran + bukti terkait.
- `POST /report-penumpang` — Auto-kalkulasi selisih & anomali server-side, trigger notifikasi otomatis jika `CCTV > Manifest`.
- `PUT /report-penumpang/:id` / `DELETE /report-penumpang/:id`
- `POST /report-penumpang/:id/escalate` — Eskalasi ke Rekap Pelanggaran (anti-duplikat via unique constraint `reportPenumpangId`).
- `POST /report-penumpang/:id/attachments` — Multipart `file` (PDF/JPG/PNG/WebP).
- `GET /report-penumpang/attachments/:detailId/download`
- `GET /report-penumpang/export?format=xlsx|pdf&jenisTrayek=`

## 6. Maintenance CCTV
- `GET /maintenance-cctv?jenisTrayek=AKDP|AKAP&archived=false|true&status=&search=&page=1`
- `GET /maintenance-cctv/:id`
- `POST /maintenance-cctv` / `PUT /maintenance-cctv/:id` / `DELETE /maintenance-cctv/:id`
- `POST /maintenance-cctv/:id/complete` — Body `{ verifikatorNama, catatanVerifikasi, confirmedNormal: true, tanggalSelesai? }`.
- `POST /maintenance-cctv/:id/archive` — Arsipkan laporan yang sudah `COMPLETE`.
- `POST /maintenance-cctv/:id/photos` — Multipart `file` + `tipe` (`kondisi` | `perbaikan`).
- `GET /maintenance-cctv/:id/photos/:tipe`

## 7. Rekap Pelanggaran
- `GET /pelanggaran?jenisTrayek=AKDP|AKAP&status=&jenisPelanggaran=&search=&page=1`
- `GET /pelanggaran/:id` — Detail + timeline + bukti CCTV terkait.
- `POST /pelanggaran` / `PUT /pelanggaran/:id` / `DELETE /pelanggaran/:id`
- `POST /pelanggaran/:id/timeline` — Multipart opsional `file` + `{ status?, result?, catatan }`.
- `GET /pelanggaran/timeline/:historyId/download`
- `GET /pelanggaran/export?format=xlsx|pdf&jenisTrayek=`

## 8. Bukti CCTV & Resumable Upload
- `GET /bukti-cctv?jenisTrayek=&search=&page=1`
- `POST /bukti-cctv` / `PUT /bukti-cctv/:id` / `DELETE /bukti-cctv/:id`
- `POST /bukti-cctv/uploads/init` — Mulai sesi upload chunked (MP4/MOV/WebM/PDF).
- `PUT /bukti-cctv/uploads/:uploadId/chunk/:index` — Upload potongan file (`chunk`), validasi magic bytes pada chunk 0.
- `GET /bukti-cctv/uploads/:uploadId/status` — Cek chunk yang sudah tersimpan untuk resume.
- `POST /bukti-cctv/uploads/:uploadId/complete` — Gabungkan chunk, hitung SHA-256, simpan metadata MySQL.
- `POST /bukti-cctv/:id/documents` — Upload cepat dokumen PDF pendukung.
- `GET /bukti-cctv/files/:fileId/stream` — Streaming HTTP Range `206` (autentikasi).
- `GET /bukti-cctv/files/:fileId/download` — Unduh file (autentikasi).
- `DELETE /bukti-cctv/files/:fileId`
- `POST /bukti-cctv/:id/share` — Generate token publik acak aman.
- `PATCH /bukti-cctv/share/:tokenId` — Ubah label, expiry, `allowDownload`, `isActive`.
- `POST /bukti-cctv/share/:tokenId/revoke` / `POST /bukti-cctv/share/:tokenId/reactivate`
- `GET /bukti-cctv/share/:tokenId/logs` — Riwayat waktu & IP akses tautan.

## 9. Public Share (TANPA LOGIN)
Terisolasi ketat: hanya mengembalikan tepat 1 record bukti sesuai token valid, tanpa `storageKey`, ID internal, atau daftar bukti lain.
- `GET /public/bukti/:token`
- `GET /public/bukti/:token/files/:fileId/stream` — Streaming HTTP Range `206`.
- `GET /public/bukti/:token/files/:fileId/download` — Ditolak `403` jika `allowDownload === false`.

## 10. Laporan Okupansi (Otomatis dari Report Penumpang)
- `GET /okupansi?jenisTrayek=AKDP|AKAP&bulan=0..12&tahun=2026&trayekId=&armadaId=&katalogKelasId=&onlyFinal=false`
- `GET /okupansi/export?format=xlsx|csv|pdf&...`

## 11. Pengguna, Log Aktivitas, Notifikasi, Pencarian, Pengaturan
- `GET /users` / `POST /users` / `PUT /users/:id` / `DELETE /users/:id`
- `GET /users/roles` / `PUT /users/roles/:roleId/permissions`
- `GET /activity-logs?module=&action=&search=&startDate=&endDate=&page=1`
- `GET /notifications` / `POST /notifications/:id/read` / `POST /notifications/read-all`
- `GET /search?q=&startDate=&endDate=`
- `GET /settings` / `PUT /settings/:key`
