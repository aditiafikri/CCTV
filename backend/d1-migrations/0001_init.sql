-- CreateTable
CREATE TABLE "roles" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "roleId" INTEGER NOT NULL,
    "permissionId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "role_permissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "permissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "users" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "username" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "phone" TEXT,
    "jabatan" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" DATETIME,
    "roleId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "users_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "trayek" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kodeTrayek" TEXT NOT NULL,
    "namaTrayek" TEXT NOT NULL,
    "jenisTrayek" TEXT NOT NULL,
    "kotaAsal" TEXT NOT NULL,
    "kotaTujuan" TEXT NOT NULL,
    "jarakKm" INTEGER,
    "estimasiJam" REAL,
    "keterangan" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);

-- CreateTable
CREATE TABLE "titik_pemeriksaan" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "trayekId" INTEGER NOT NULL,
    "urutan" INTEGER NOT NULL,
    "kodeTitik" TEXT,
    "namaTitik" TEXT NOT NULL,
    "tipeTitik" TEXT NOT NULL DEFAULT 'PERANTARA',
    "isCountedForOccupancy" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "titik_pemeriksaan_trayekId_fkey" FOREIGN KEY ("trayekId") REFERENCES "trayek" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "katalog_kelas" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kodeSeri" TEXT NOT NULL,
    "namaSeri" TEXT NOT NULL,
    "kategoriKelas" TEXT NOT NULL,
    "jumlahSeat" INTEGER NOT NULL,
    "konfigurasiSeat" TEXT NOT NULL,
    "fasilitas" JSONB NOT NULL,
    "deskripsi" TEXT,
    "warnaBadge" TEXT NOT NULL DEFAULT '#9A6B3F',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);

-- CreateTable
CREATE TABLE "armada" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kodeArmada" TEXT NOT NULL,
    "platNomor" TEXT NOT NULL,
    "namaArmada" TEXT NOT NULL,
    "namaSopir" TEXT,
    "jenisTrayek" TEXT NOT NULL,
    "trayekId" INTEGER NOT NULL,
    "kapasitasKursi" INTEGER NOT NULL,
    "tahunArmada" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'AKTIF',
    "isSimulasi" BOOLEAN NOT NULL DEFAULT false,
    "keterangan" TEXT,
    "tanggalInput" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "armada_trayekId_fkey" FOREIGN KEY ("trayekId") REFERENCES "trayek" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "armada_kelas" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "armadaId" INTEGER NOT NULL,
    "katalogKelasId" INTEGER NOT NULL,
    "catatan" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "armada_kelas_armadaId_fkey" FOREIGN KEY ("armadaId") REFERENCES "armada" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "armada_kelas_katalogKelasId_fkey" FOREIGN KEY ("katalogKelasId") REFERENCES "katalog_kelas" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "armada_history" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "armadaId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "changedByNama" TEXT NOT NULL,
    "changesJson" JSONB,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "armada_history_armadaId_fkey" FOREIGN KEY ("armadaId") REFERENCES "armada" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "report_penumpang" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nomorReport" TEXT NOT NULL,
    "jenisTrayek" TEXT NOT NULL,
    "tanggalPerjalanan" DATETIME NOT NULL,
    "jamKeberangkatan" TEXT NOT NULL,
    "armadaId" INTEGER,
    "isBackupArmada" BOOLEAN NOT NULL DEFAULT false,
    "backupArmadaLabel" TEXT,
    "trayekId" INTEGER NOT NULL,
    "katalogKelasId" INTEGER,
    "namaSopir" TEXT NOT NULL,
    "namaCrew" TEXT,
    "picMonitoringId" INTEGER,
    "picMonitoringNama" TEXT NOT NULL,
    "slotUrutan" INTEGER,
    "arahRute" TEXT,
    "warnaStatus" TEXT NOT NULL DEFAULT 'PUTIH',
    "loketVal" INTEGER,
    "manifestVal" INTEGER,
    "cctvVal" INTEGER,
    "selisihTanya" INTEGER,
    "jumlahNumpangTransit" INTEGER,
    "jumlahAkhirPku" INTEGER,
    "jumlahAkhirDumai" INTEGER,
    "totalLoket" INTEGER NOT NULL DEFAULT 0,
    "totalManifest" INTEGER NOT NULL DEFAULT 0,
    "totalCctv" INTEGER NOT NULL DEFAULT 0,
    "selisihCctvManifest" INTEGER NOT NULL DEFAULT 0,
    "selisihManifestLoket" INTEGER NOT NULL DEFAULT 0,
    "selisihCctvLoket" INTEGER NOT NULL DEFAULT 0,
    "tingkatAnomali" TEXT NOT NULL DEFAULT 'NORMAL',
    "indikasiPesan" TEXT,
    "statusReport" TEXT NOT NULL DEFAULT 'BELUM_DIPERIKSA',
    "isFinal" BOOLEAN NOT NULL DEFAULT false,
    "isSimulasi" BOOLEAN NOT NULL DEFAULT false,
    "catatan" TEXT,
    "hasilPemeriksaan" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "report_penumpang_armadaId_fkey" FOREIGN KEY ("armadaId") REFERENCES "armada" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "report_penumpang_trayekId_fkey" FOREIGN KEY ("trayekId") REFERENCES "trayek" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "report_penumpang_katalogKelasId_fkey" FOREIGN KEY ("katalogKelasId") REFERENCES "katalog_kelas" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "report_penumpang_picMonitoringId_fkey" FOREIGN KEY ("picMonitoringId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "report_penumpang_titik" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "reportId" INTEGER NOT NULL,
    "urutan" INTEGER NOT NULL,
    "namaTitik" TEXT NOT NULL,
    "kodeTitik" TEXT,
    "isTransit" BOOLEAN NOT NULL DEFAULT false,
    "jumlahLoket" INTEGER NOT NULL DEFAULT 0,
    "jumlahManifest" INTEGER NOT NULL DEFAULT 0,
    "jumlahCctv" INTEGER NOT NULL DEFAULT 0,
    "selisihCctvManifest" INTEGER NOT NULL DEFAULT 0,
    "selisihManifestLoket" INTEGER NOT NULL DEFAULT 0,
    "selisihCctvLoket" INTEGER NOT NULL DEFAULT 0,
    "keterangan" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "report_penumpang_titik_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "report_penumpang" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "report_penumpang_detail" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "reportId" INTEGER NOT NULL,
    "tipe" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "catatan" TEXT,
    "fileName" TEXT,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "fileSize" BIGINT,
    "changesJson" JSONB,
    "createdByNama" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "report_penumpang_detail_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "report_penumpang" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "maintenance_cctv" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nomorLaporan" TEXT NOT NULL,
    "armadaId" INTEGER NOT NULL,
    "jenisTrayek" TEXT NOT NULL,
    "jenisMasalah" TEXT NOT NULL,
    "tanggalLaporan" DATETIME NOT NULL,
    "teknisiPic" TEXT NOT NULL,
    "tanggalVisit" DATETIME,
    "keterangan" TEXT NOT NULL,
    "catatanTeknisi" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "fotoKondisiName" TEXT,
    "fotoKondisiPath" TEXT,
    "fotoPerbaikanName" TEXT,
    "fotoPerbaikanPath" TEXT,
    "tanggalSelesai" DATETIME,
    "verifikatorNama" TEXT,
    "catatanVerifikasi" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" DATETIME,
    "isSimulasi" BOOLEAN NOT NULL DEFAULT false,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "maintenance_cctv_armadaId_fkey" FOREIGN KEY ("armadaId") REFERENCES "armada" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "maintenance_history" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "maintenanceId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "statusSebelum" TEXT,
    "statusSesudah" TEXT,
    "catatan" TEXT,
    "createdByNama" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "maintenance_history_maintenanceId_fkey" FOREIGN KEY ("maintenanceId") REFERENCES "maintenance_cctv" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pelanggaran" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nomorLaporan" TEXT NOT NULL,
    "jenisTrayek" TEXT NOT NULL,
    "armadaId" INTEGER NOT NULL,
    "reportPenumpangId" INTEGER,
    "trayekId" INTEGER NOT NULL,
    "katalogKelasId" INTEGER,
    "namaSopir" TEXT NOT NULL,
    "namaCrew" TEXT,
    "tanggalKejadian" DATETIME NOT NULL,
    "jamKeberangkatan" TEXT,
    "picMonitoringId" INTEGER,
    "picMonitoringNama" TEXT NOT NULL,
    "jenisPelanggaran" TEXT NOT NULL,
    "jumlahPenumpangTerkait" INTEGER NOT NULL DEFAULT 0,
    "lokasiKejadian" TEXT,
    "selisihPenumpang" INTEGER NOT NULL DEFAULT 0,
    "findingReport" TEXT NOT NULL,
    "actionPlan" TEXT NOT NULL,
    "result" TEXT,
    "resultDetail" TEXT,
    "status" TEXT NOT NULL DEFAULT 'BELUM_SELESAI',
    "isSimulasi" BOOLEAN NOT NULL DEFAULT false,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "pelanggaran_armadaId_fkey" FOREIGN KEY ("armadaId") REFERENCES "armada" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "pelanggaran_reportPenumpangId_fkey" FOREIGN KEY ("reportPenumpangId") REFERENCES "report_penumpang" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "pelanggaran_trayekId_fkey" FOREIGN KEY ("trayekId") REFERENCES "trayek" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "pelanggaran_katalogKelasId_fkey" FOREIGN KEY ("katalogKelasId") REFERENCES "katalog_kelas" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "pelanggaran_picMonitoringId_fkey" FOREIGN KEY ("picMonitoringId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pelanggaran_history" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pelanggaranId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "statusSebelum" TEXT,
    "statusSesudah" TEXT,
    "catatan" TEXT NOT NULL,
    "fileName" TEXT,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "createdByNama" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pelanggaran_history_pelanggaranId_fkey" FOREIGN KEY ("pelanggaranId") REFERENCES "pelanggaran" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "bukti_cctv" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kodeBukti" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "armadaId" INTEGER NOT NULL,
    "jenisTrayek" TEXT NOT NULL,
    "katalogKelasId" INTEGER,
    "tanggalKejadian" DATETIME NOT NULL,
    "jamKejadian" TEXT NOT NULL,
    "ruteLabel" TEXT NOT NULL,
    "namaSopir" TEXT NOT NULL,
    "namaCrew" TEXT,
    "picPengunggahId" INTEGER,
    "picPengunggahNama" TEXT NOT NULL,
    "catatan" TEXT,
    "isSimulasi" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "bukti_cctv_armadaId_fkey" FOREIGN KEY ("armadaId") REFERENCES "armada" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "bukti_cctv_katalogKelasId_fkey" FOREIGN KEY ("katalogKelasId") REFERENCES "katalog_kelas" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "bukti_cctv_picPengunggahId_fkey" FOREIGN KEY ("picPengunggahId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "bukti_cctv_files" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "buktiCctvId" INTEGER NOT NULL,
    "kategori" TEXT NOT NULL,
    "subKategori" TEXT,
    "originalName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "mimeType" TEXT NOT NULL,
    "fileSize" BIGINT NOT NULL,
    "durationSec" INTEGER,
    "checksumSha256" TEXT,
    "uploadStatus" TEXT NOT NULL DEFAULT 'COMPLETED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bukti_cctv_files_buktiCctvId_fkey" FOREIGN KEY ("buktiCctvId") REFERENCES "bukti_cctv" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "bukti_report_links" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "buktiCctvId" INTEGER NOT NULL,
    "reportPenumpangId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bukti_report_links_buktiCctvId_fkey" FOREIGN KEY ("buktiCctvId") REFERENCES "bukti_cctv" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "bukti_report_links_reportPenumpangId_fkey" FOREIGN KEY ("reportPenumpangId") REFERENCES "report_penumpang" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "bukti_pelanggaran_links" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "buktiCctvId" INTEGER NOT NULL,
    "pelanggaranId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bukti_pelanggaran_links_buktiCctvId_fkey" FOREIGN KEY ("buktiCctvId") REFERENCES "bukti_cctv" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "bukti_pelanggaran_links_pelanggaranId_fkey" FOREIGN KEY ("pelanggaranId") REFERENCES "pelanggaran" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "public_share_tokens" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "buktiCctvId" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "label" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "allowDownload" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" DATETIME,
    "accessCount" INTEGER NOT NULL DEFAULT 0,
    "lastAccessedAt" DATETIME,
    "createdByNama" TEXT,
    "revokedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "public_share_tokens_buktiCctvId_fkey" FOREIGN KEY ("buktiCctvId") REFERENCES "bukti_cctv" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "public_share_access_logs" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "shareId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "fileName" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "accessedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "public_share_access_logs_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "public_share_tokens" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "upload_sessions" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "uploadId" TEXT NOT NULL,
    "buktiCctvId" INTEGER NOT NULL,
    "userId" INTEGER,
    "kategori" TEXT NOT NULL,
    "subKategori" TEXT,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "totalSize" BIGINT NOT NULL,
    "chunkSize" INTEGER NOT NULL,
    "totalChunks" INTEGER NOT NULL,
    "uploadedChunks" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADING',
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "upload_sessions_buktiCctvId_fkey" FOREIGN KEY ("buktiCctvId") REFERENCES "bukti_cctv" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "upload_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "okupansi_snapshot" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jenisTrayek" TEXT NOT NULL,
    "bulan" INTEGER NOT NULL,
    "tahun" INTEGER NOT NULL,
    "trayekId" INTEGER,
    "totalTrip" INTEGER NOT NULL DEFAULT 0,
    "totalLoket" INTEGER NOT NULL DEFAULT 0,
    "totalManifest" INTEGER NOT NULL DEFAULT 0,
    "totalCctv" INTEGER NOT NULL DEFAULT 0,
    "totalSelisih" INTEGER NOT NULL DEFAULT 0,
    "tripSesuai" INTEGER NOT NULL DEFAULT 0,
    "tripAnomali" INTEGER NOT NULL DEFAULT 0,
    "snapshotJson" JSONB,
    "generatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "okupansi_snapshot_trayekId_fkey" FOREIGN KEY ("trayekId") REFERENCES "trayek" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER,
    "userNama" TEXT NOT NULL,
    "userRole" TEXT,
    "action" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "activity_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER,
    "type" TEXT NOT NULL DEFAULT 'INFO',
    "module" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "linkPath" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'general',
    "description" TEXT,
    "updatedBy" TEXT,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_roleId_permissionId_key" ON "role_permissions"("roleId", "permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_roleId_idx" ON "users"("roleId");

-- CreateIndex
CREATE INDEX "users_isActive_idx" ON "users"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "trayek_kodeTrayek_key" ON "trayek"("kodeTrayek");

-- CreateIndex
CREATE INDEX "trayek_jenisTrayek_idx" ON "trayek"("jenisTrayek");

-- CreateIndex
CREATE INDEX "trayek_isActive_idx" ON "trayek"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "titik_pemeriksaan_trayekId_urutan_key" ON "titik_pemeriksaan"("trayekId", "urutan");

-- CreateIndex
CREATE UNIQUE INDEX "katalog_kelas_kodeSeri_key" ON "katalog_kelas"("kodeSeri");

-- CreateIndex
CREATE INDEX "katalog_kelas_isActive_idx" ON "katalog_kelas"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "armada_kodeArmada_key" ON "armada"("kodeArmada");

-- CreateIndex
CREATE UNIQUE INDEX "armada_platNomor_key" ON "armada"("platNomor");

-- CreateIndex
CREATE INDEX "armada_jenisTrayek_status_idx" ON "armada"("jenisTrayek", "status");

-- CreateIndex
CREATE INDEX "armada_trayekId_idx" ON "armada"("trayekId");

-- CreateIndex
CREATE INDEX "armada_platNomor_idx" ON "armada"("platNomor");

-- CreateIndex
CREATE UNIQUE INDEX "armada_kelas_armadaId_key" ON "armada_kelas"("armadaId");

-- CreateIndex
CREATE INDEX "armada_kelas_katalogKelasId_idx" ON "armada_kelas"("katalogKelasId");

-- CreateIndex
CREATE INDEX "armada_history_armadaId_createdAt_idx" ON "armada_history"("armadaId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "report_penumpang_nomorReport_key" ON "report_penumpang"("nomorReport");

-- CreateIndex
CREATE INDEX "report_penumpang_jenisTrayek_tanggalPerjalanan_idx" ON "report_penumpang"("jenisTrayek", "tanggalPerjalanan");

-- CreateIndex
CREATE INDEX "report_penumpang_armadaId_idx" ON "report_penumpang"("armadaId");

-- CreateIndex
CREATE INDEX "report_penumpang_trayekId_idx" ON "report_penumpang"("trayekId");

-- CreateIndex
CREATE INDEX "report_penumpang_statusReport_idx" ON "report_penumpang"("statusReport");

-- CreateIndex
CREATE INDEX "report_penumpang_tingkatAnomali_idx" ON "report_penumpang"("tingkatAnomali");

-- CreateIndex
CREATE INDEX "report_penumpang_titik_namaTitik_idx" ON "report_penumpang_titik"("namaTitik");

-- CreateIndex
CREATE UNIQUE INDEX "report_penumpang_titik_reportId_urutan_key" ON "report_penumpang_titik"("reportId", "urutan");

-- CreateIndex
CREATE INDEX "report_penumpang_detail_reportId_tipe_idx" ON "report_penumpang_detail"("reportId", "tipe");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_cctv_nomorLaporan_key" ON "maintenance_cctv"("nomorLaporan");

-- CreateIndex
CREATE INDEX "maintenance_cctv_jenisTrayek_isArchived_status_idx" ON "maintenance_cctv"("jenisTrayek", "isArchived", "status");

-- CreateIndex
CREATE INDEX "maintenance_cctv_armadaId_idx" ON "maintenance_cctv"("armadaId");

-- CreateIndex
CREATE INDEX "maintenance_cctv_tanggalLaporan_idx" ON "maintenance_cctv"("tanggalLaporan");

-- CreateIndex
CREATE INDEX "maintenance_history_maintenanceId_createdAt_idx" ON "maintenance_history"("maintenanceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "pelanggaran_nomorLaporan_key" ON "pelanggaran"("nomorLaporan");

-- CreateIndex
CREATE UNIQUE INDEX "pelanggaran_reportPenumpangId_key" ON "pelanggaran"("reportPenumpangId");

-- CreateIndex
CREATE INDEX "pelanggaran_jenisTrayek_status_idx" ON "pelanggaran"("jenisTrayek", "status");

-- CreateIndex
CREATE INDEX "pelanggaran_armadaId_idx" ON "pelanggaran"("armadaId");

-- CreateIndex
CREATE INDEX "pelanggaran_tanggalKejadian_idx" ON "pelanggaran"("tanggalKejadian");

-- CreateIndex
CREATE INDEX "pelanggaran_history_pelanggaranId_createdAt_idx" ON "pelanggaran_history"("pelanggaranId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "bukti_cctv_kodeBukti_key" ON "bukti_cctv"("kodeBukti");

-- CreateIndex
CREATE INDEX "bukti_cctv_jenisTrayek_tanggalKejadian_idx" ON "bukti_cctv"("jenisTrayek", "tanggalKejadian");

-- CreateIndex
CREATE INDEX "bukti_cctv_armadaId_idx" ON "bukti_cctv"("armadaId");

-- CreateIndex
CREATE INDEX "bukti_cctv_files_buktiCctvId_kategori_idx" ON "bukti_cctv_files"("buktiCctvId", "kategori");

-- CreateIndex
CREATE UNIQUE INDEX "bukti_report_links_buktiCctvId_reportPenumpangId_key" ON "bukti_report_links"("buktiCctvId", "reportPenumpangId");

-- CreateIndex
CREATE UNIQUE INDEX "bukti_pelanggaran_links_buktiCctvId_pelanggaranId_key" ON "bukti_pelanggaran_links"("buktiCctvId", "pelanggaranId");

-- CreateIndex
CREATE UNIQUE INDEX "public_share_tokens_token_key" ON "public_share_tokens"("token");

-- CreateIndex
CREATE INDEX "public_share_tokens_buktiCctvId_idx" ON "public_share_tokens"("buktiCctvId");

-- CreateIndex
CREATE INDEX "public_share_tokens_isActive_isRevoked_expiresAt_idx" ON "public_share_tokens"("isActive", "isRevoked", "expiresAt");

-- CreateIndex
CREATE INDEX "public_share_access_logs_shareId_accessedAt_idx" ON "public_share_access_logs"("shareId", "accessedAt");

-- CreateIndex
CREATE UNIQUE INDEX "upload_sessions_uploadId_key" ON "upload_sessions"("uploadId");

-- CreateIndex
CREATE INDEX "upload_sessions_buktiCctvId_idx" ON "upload_sessions"("buktiCctvId");

-- CreateIndex
CREATE INDEX "upload_sessions_status_expiresAt_idx" ON "upload_sessions"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "okupansi_snapshot_jenisTrayek_tahun_bulan_idx" ON "okupansi_snapshot"("jenisTrayek", "tahun", "bulan");

-- CreateIndex
CREATE INDEX "activity_logs_module_createdAt_idx" ON "activity_logs"("module", "createdAt");

-- CreateIndex
CREATE INDEX "activity_logs_userId_idx" ON "activity_logs"("userId");

-- CreateIndex
CREATE INDEX "activity_logs_createdAt_idx" ON "activity_logs"("createdAt");

-- CreateIndex
CREATE INDEX "notifications_userId_isRead_createdAt_idx" ON "notifications"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_key_key" ON "system_settings"("key");

-- CreateIndex
CREATE INDEX "system_settings_category_idx" ON "system_settings"("category");

