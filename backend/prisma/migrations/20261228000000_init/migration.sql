-- CreateTable
CREATE TABLE `roles` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(255) NULL,
    `isSystem` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `roles_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permissions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(100) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `module` VARCHAR(80) NOT NULL,
    `description` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `permissions_code_key`(`code`),
    INDEX `permissions_module_idx`(`module`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_permissions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `roleId` INTEGER NOT NULL,
    `permissionId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `role_permissions_roleId_permissionId_key`(`roleId`, `permissionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(60) NOT NULL,
    `email` VARCHAR(150) NOT NULL,
    `fullName` VARCHAR(150) NOT NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `phone` VARCHAR(30) NULL,
    `jabatan` VARCHAR(100) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastLoginAt` DATETIME(3) NULL,
    `roleId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_roleId_idx`(`roleId`),
    INDEX `users_isActive_idx`(`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trayek` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kodeTrayek` VARCHAR(40) NOT NULL,
    `namaTrayek` VARCHAR(150) NOT NULL,
    `jenisTrayek` ENUM('AKDP', 'AKAP') NOT NULL,
    `kotaAsal` VARCHAR(100) NOT NULL,
    `kotaTujuan` VARCHAR(100) NOT NULL,
    `jarakKm` INTEGER NULL,
    `estimasiJam` DECIMAL(5, 2) NULL,
    `keterangan` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `trayek_kodeTrayek_key`(`kodeTrayek`),
    INDEX `trayek_jenisTrayek_idx`(`jenisTrayek`),
    INDEX `trayek_isActive_idx`(`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `titik_pemeriksaan` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `trayekId` INTEGER NOT NULL,
    `urutan` INTEGER NOT NULL,
    `kodeTitik` VARCHAR(20) NULL,
    `namaTitik` VARCHAR(100) NOT NULL,
    `tipeTitik` ENUM('KEBERANGKATAN', 'PERANTARA', 'TRANSIT', 'TUJUAN') NOT NULL DEFAULT 'PERANTARA',
    `isCountedForOccupancy` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `titik_pemeriksaan_trayekId_urutan_key`(`trayekId`, `urutan`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `katalog_kelas` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kodeSeri` VARCHAR(30) NOT NULL,
    `namaSeri` VARCHAR(80) NOT NULL,
    `kategoriKelas` VARCHAR(80) NOT NULL,
    `jumlahSeat` INTEGER NOT NULL,
    `konfigurasiSeat` VARCHAR(30) NOT NULL,
    `fasilitas` JSON NOT NULL,
    `deskripsi` TEXT NULL,
    `warnaBadge` VARCHAR(20) NOT NULL DEFAULT '#9A6B3F',
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `katalog_kelas_kodeSeri_key`(`kodeSeri`),
    INDEX `katalog_kelas_isActive_idx`(`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `armada` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kodeArmada` VARCHAR(40) NOT NULL,
    `platNomor` VARCHAR(30) NOT NULL,
    `namaArmada` VARCHAR(120) NOT NULL,
    `jenisTrayek` ENUM('AKDP', 'AKAP') NOT NULL,
    `trayekId` INTEGER NOT NULL,
    `kapasitasKursi` INTEGER NOT NULL,
    `tahunArmada` INTEGER NULL,
    `status` ENUM('AKTIF', 'MAINTENANCE', 'NONAKTIF') NOT NULL DEFAULT 'AKTIF',
    `isSimulasi` BOOLEAN NOT NULL DEFAULT false,
    `keterangan` TEXT NULL,
    `tanggalInput` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `armada_kodeArmada_key`(`kodeArmada`),
    UNIQUE INDEX `armada_platNomor_key`(`platNomor`),
    INDEX `armada_jenisTrayek_status_idx`(`jenisTrayek`, `status`),
    INDEX `armada_trayekId_idx`(`trayekId`),
    INDEX `armada_platNomor_idx`(`platNomor`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `armada_kelas` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `armadaId` INTEGER NOT NULL,
    `katalogKelasId` INTEGER NOT NULL,
    `catatan` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `armada_kelas_armadaId_key`(`armadaId`),
    INDEX `armada_kelas_katalogKelasId_idx`(`katalogKelasId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `armada_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `armadaId` INTEGER NOT NULL,
    `action` VARCHAR(60) NOT NULL,
    `changedByNama` VARCHAR(150) NOT NULL,
    `changesJson` JSON NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `armada_history_armadaId_createdAt_idx`(`armadaId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `report_penumpang` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nomorReport` VARCHAR(50) NOT NULL,
    `jenisTrayek` ENUM('AKDP', 'AKAP') NOT NULL,
    `tanggalPerjalanan` DATE NOT NULL,
    `jamKeberangkatan` VARCHAR(10) NOT NULL,
    `armadaId` INTEGER NOT NULL,
    `trayekId` INTEGER NOT NULL,
    `katalogKelasId` INTEGER NULL,
    `namaSopir` VARCHAR(120) NOT NULL,
    `namaCrew` VARCHAR(120) NULL,
    `picMonitoringId` INTEGER NULL,
    `picMonitoringNama` VARCHAR(120) NOT NULL,
    `totalLoket` INTEGER NOT NULL DEFAULT 0,
    `totalManifest` INTEGER NOT NULL DEFAULT 0,
    `totalCctv` INTEGER NOT NULL DEFAULT 0,
    `selisihCctvManifest` INTEGER NOT NULL DEFAULT 0,
    `selisihManifestLoket` INTEGER NOT NULL DEFAULT 0,
    `selisihCctvLoket` INTEGER NOT NULL DEFAULT 0,
    `tingkatAnomali` ENUM('NORMAL', 'PERLU_PEMERIKSAAN', 'INDIKASI_PELANGGARAN') NOT NULL DEFAULT 'NORMAL',
    `indikasiPesan` VARCHAR(255) NULL,
    `statusReport` ENUM('BELUM_DIPERIKSA', 'SEDANG_DIPERIKSA', 'OKE', 'NUMPANG_TRANSIT', 'TIDAK_ADA_SJ', 'TIDAK_ADA_CCTV', 'MANIFEST_BELUM_FIX', 'TIDAK_ADA_KETERANGAN', 'PERLU_INVESTIGASI', 'ADA_PELANGGARAN', 'PERJALANAN_OFF', 'SELESAI') NOT NULL DEFAULT 'BELUM_DIPERIKSA',
    `isFinal` BOOLEAN NOT NULL DEFAULT false,
    `isSimulasi` BOOLEAN NOT NULL DEFAULT false,
    `catatan` TEXT NULL,
    `hasilPemeriksaan` TEXT NULL,
    `createdById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `report_penumpang_nomorReport_key`(`nomorReport`),
    INDEX `report_penumpang_jenisTrayek_tanggalPerjalanan_idx`(`jenisTrayek`, `tanggalPerjalanan`),
    INDEX `report_penumpang_armadaId_idx`(`armadaId`),
    INDEX `report_penumpang_trayekId_idx`(`trayekId`),
    INDEX `report_penumpang_statusReport_idx`(`statusReport`),
    INDEX `report_penumpang_tingkatAnomali_idx`(`tingkatAnomali`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `report_penumpang_titik` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `urutan` INTEGER NOT NULL,
    `namaTitik` VARCHAR(100) NOT NULL,
    `kodeTitik` VARCHAR(20) NULL,
    `isTransit` BOOLEAN NOT NULL DEFAULT false,
    `jumlahLoket` INTEGER NOT NULL DEFAULT 0,
    `jumlahManifest` INTEGER NOT NULL DEFAULT 0,
    `jumlahCctv` INTEGER NOT NULL DEFAULT 0,
    `selisihCctvManifest` INTEGER NOT NULL DEFAULT 0,
    `selisihManifestLoket` INTEGER NOT NULL DEFAULT 0,
    `selisihCctvLoket` INTEGER NOT NULL DEFAULT 0,
    `keterangan` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `report_penumpang_titik_namaTitik_idx`(`namaTitik`),
    UNIQUE INDEX `report_penumpang_titik_reportId_urutan_key`(`reportId`, `urutan`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `report_penumpang_detail` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `tipe` VARCHAR(30) NOT NULL,
    `judul` VARCHAR(150) NOT NULL,
    `catatan` TEXT NULL,
    `fileName` VARCHAR(255) NULL,
    `storageKey` VARCHAR(500) NULL,
    `mimeType` VARCHAR(100) NULL,
    `fileSize` BIGINT NULL,
    `changesJson` JSON NULL,
    `createdByNama` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `report_penumpang_detail_reportId_tipe_idx`(`reportId`, `tipe`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_cctv` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nomorLaporan` VARCHAR(50) NOT NULL,
    `armadaId` INTEGER NOT NULL,
    `jenisTrayek` ENUM('AKDP', 'AKAP') NOT NULL,
    `jenisMasalah` VARCHAR(120) NOT NULL,
    `tanggalLaporan` DATE NOT NULL,
    `teknisiPic` VARCHAR(120) NOT NULL,
    `tanggalVisit` DATE NULL,
    `keterangan` TEXT NOT NULL,
    `catatanTeknisi` TEXT NULL,
    `status` ENUM('PENDING', 'PROSES', 'MENUNGGU_SPAREPART', 'MENUNGGU_JADWAL_VISIT', 'COMPLETE') NOT NULL DEFAULT 'PENDING',
    `fotoKondisiName` VARCHAR(255) NULL,
    `fotoKondisiPath` VARCHAR(500) NULL,
    `fotoPerbaikanName` VARCHAR(255) NULL,
    `fotoPerbaikanPath` VARCHAR(500) NULL,
    `tanggalSelesai` DATETIME(3) NULL,
    `verifikatorNama` VARCHAR(120) NULL,
    `catatanVerifikasi` TEXT NULL,
    `isArchived` BOOLEAN NOT NULL DEFAULT false,
    `archivedAt` DATETIME(3) NULL,
    `isSimulasi` BOOLEAN NOT NULL DEFAULT false,
    `createdById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `maintenance_cctv_nomorLaporan_key`(`nomorLaporan`),
    INDEX `maintenance_cctv_jenisTrayek_isArchived_status_idx`(`jenisTrayek`, `isArchived`, `status`),
    INDEX `maintenance_cctv_armadaId_idx`(`armadaId`),
    INDEX `maintenance_cctv_tanggalLaporan_idx`(`tanggalLaporan`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `maintenanceId` INTEGER NOT NULL,
    `action` VARCHAR(60) NOT NULL,
    `statusSebelum` VARCHAR(50) NULL,
    `statusSesudah` VARCHAR(50) NULL,
    `catatan` TEXT NULL,
    `createdByNama` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_history_maintenanceId_createdAt_idx`(`maintenanceId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pelanggaran` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nomorLaporan` VARCHAR(50) NOT NULL,
    `jenisTrayek` ENUM('AKDP', 'AKAP') NOT NULL,
    `armadaId` INTEGER NOT NULL,
    `reportPenumpangId` INTEGER NULL,
    `trayekId` INTEGER NOT NULL,
    `katalogKelasId` INTEGER NULL,
    `namaSopir` VARCHAR(120) NOT NULL,
    `namaCrew` VARCHAR(120) NULL,
    `tanggalKejadian` DATE NOT NULL,
    `jamKeberangkatan` VARCHAR(10) NULL,
    `picMonitoringId` INTEGER NULL,
    `picMonitoringNama` VARCHAR(120) NOT NULL,
    `jenisPelanggaran` VARCHAR(120) NOT NULL,
    `jumlahPenumpangTerkait` INTEGER NOT NULL DEFAULT 0,
    `lokasiKejadian` VARCHAR(150) NULL,
    `selisihPenumpang` INTEGER NOT NULL DEFAULT 0,
    `findingReport` TEXT NOT NULL,
    `actionPlan` TEXT NOT NULL,
    `result` VARCHAR(100) NULL,
    `resultDetail` TEXT NULL,
    `status` ENUM('BELUM_SELESAI', 'PROSES', 'MENUNGGU_KLARIFIKASI', 'MENUNGGU_KEPUTUSAN', 'SELESAI') NOT NULL DEFAULT 'BELUM_SELESAI',
    `isSimulasi` BOOLEAN NOT NULL DEFAULT false,
    `createdById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `pelanggaran_nomorLaporan_key`(`nomorLaporan`),
    UNIQUE INDEX `pelanggaran_reportPenumpangId_key`(`reportPenumpangId`),
    INDEX `pelanggaran_jenisTrayek_status_idx`(`jenisTrayek`, `status`),
    INDEX `pelanggaran_armadaId_idx`(`armadaId`),
    INDEX `pelanggaran_tanggalKejadian_idx`(`tanggalKejadian`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pelanggaran_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `pelanggaranId` INTEGER NOT NULL,
    `action` VARCHAR(60) NOT NULL,
    `statusSebelum` VARCHAR(50) NULL,
    `statusSesudah` VARCHAR(50) NULL,
    `catatan` TEXT NOT NULL,
    `fileName` VARCHAR(255) NULL,
    `storageKey` VARCHAR(500) NULL,
    `mimeType` VARCHAR(100) NULL,
    `createdByNama` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pelanggaran_history_pelanggaranId_createdAt_idx`(`pelanggaranId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bukti_cctv` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kodeBukti` VARCHAR(50) NOT NULL,
    `judul` VARCHAR(200) NOT NULL,
    `armadaId` INTEGER NOT NULL,
    `jenisTrayek` ENUM('AKDP', 'AKAP') NOT NULL,
    `katalogKelasId` INTEGER NULL,
    `tanggalKejadian` DATE NOT NULL,
    `jamKejadian` VARCHAR(10) NOT NULL,
    `ruteLabel` VARCHAR(150) NOT NULL,
    `namaSopir` VARCHAR(120) NOT NULL,
    `namaCrew` VARCHAR(120) NULL,
    `picPengunggahId` INTEGER NULL,
    `picPengunggahNama` VARCHAR(120) NOT NULL,
    `catatan` TEXT NULL,
    `isSimulasi` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `bukti_cctv_kodeBukti_key`(`kodeBukti`),
    INDEX `bukti_cctv_jenisTrayek_tanggalKejadian_idx`(`jenisTrayek`, `tanggalKejadian`),
    INDEX `bukti_cctv_armadaId_idx`(`armadaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bukti_cctv_files` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `buktiCctvId` INTEGER NOT NULL,
    `kategori` ENUM('VIDEO', 'DOKUMEN_PDF') NOT NULL,
    `subKategori` VARCHAR(80) NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `storageKey` VARCHAR(500) NOT NULL,
    `storageDriver` VARCHAR(20) NOT NULL DEFAULT 'local',
    `mimeType` VARCHAR(100) NOT NULL,
    `fileSize` BIGINT NOT NULL,
    `durationSec` INTEGER NULL,
    `checksumSha256` VARCHAR(64) NULL,
    `uploadStatus` ENUM('PENDING', 'UPLOADING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'COMPLETED',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `bukti_cctv_files_buktiCctvId_kategori_idx`(`buktiCctvId`, `kategori`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bukti_report_links` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `buktiCctvId` INTEGER NOT NULL,
    `reportPenumpangId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `bukti_report_links_buktiCctvId_reportPenumpangId_key`(`buktiCctvId`, `reportPenumpangId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bukti_pelanggaran_links` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `buktiCctvId` INTEGER NOT NULL,
    `pelanggaranId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `bukti_pelanggaran_links_buktiCctvId_pelanggaranId_key`(`buktiCctvId`, `pelanggaranId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `public_share_tokens` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `buktiCctvId` INTEGER NOT NULL,
    `token` VARCHAR(80) NOT NULL,
    `label` VARCHAR(120) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `isRevoked` BOOLEAN NOT NULL DEFAULT false,
    `allowDownload` BOOLEAN NOT NULL DEFAULT true,
    `expiresAt` DATETIME(3) NULL,
    `accessCount` INTEGER NOT NULL DEFAULT 0,
    `lastAccessedAt` DATETIME(3) NULL,
    `createdByNama` VARCHAR(120) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `public_share_tokens_token_key`(`token`),
    INDEX `public_share_tokens_buktiCctvId_idx`(`buktiCctvId`),
    INDEX `public_share_tokens_isActive_isRevoked_expiresAt_idx`(`isActive`, `isRevoked`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `public_share_access_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `shareId` INTEGER NOT NULL,
    `action` VARCHAR(40) NOT NULL,
    `fileName` VARCHAR(255) NULL,
    `ipAddress` VARCHAR(60) NULL,
    `userAgent` VARCHAR(255) NULL,
    `accessedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `public_share_access_logs_shareId_accessedAt_idx`(`shareId`, `accessedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `upload_sessions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `uploadId` VARCHAR(80) NOT NULL,
    `buktiCctvId` INTEGER NOT NULL,
    `userId` INTEGER NULL,
    `kategori` ENUM('VIDEO', 'DOKUMEN_PDF') NOT NULL,
    `subKategori` VARCHAR(80) NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(100) NOT NULL,
    `totalSize` BIGINT NOT NULL,
    `chunkSize` INTEGER NOT NULL,
    `totalChunks` INTEGER NOT NULL,
    `uploadedChunks` JSON NOT NULL,
    `status` ENUM('PENDING', 'UPLOADING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'UPLOADING',
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `upload_sessions_uploadId_key`(`uploadId`),
    INDEX `upload_sessions_buktiCctvId_idx`(`buktiCctvId`),
    INDEX `upload_sessions_status_expiresAt_idx`(`status`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `okupansi_snapshot` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `jenisTrayek` ENUM('AKDP', 'AKAP') NOT NULL,
    `bulan` INTEGER NOT NULL,
    `tahun` INTEGER NOT NULL,
    `trayekId` INTEGER NULL,
    `totalTrip` INTEGER NOT NULL DEFAULT 0,
    `totalLoket` INTEGER NOT NULL DEFAULT 0,
    `totalManifest` INTEGER NOT NULL DEFAULT 0,
    `totalCctv` INTEGER NOT NULL DEFAULT 0,
    `totalSelisih` INTEGER NOT NULL DEFAULT 0,
    `tripSesuai` INTEGER NOT NULL DEFAULT 0,
    `tripAnomali` INTEGER NOT NULL DEFAULT 0,
    `snapshotJson` JSON NULL,
    `generatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `okupansi_snapshot_jenisTrayek_tahun_bulan_idx`(`jenisTrayek`, `tahun`, `bulan`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `activity_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NULL,
    `userNama` VARCHAR(120) NOT NULL,
    `userRole` VARCHAR(60) NULL,
    `action` VARCHAR(80) NOT NULL,
    `module` VARCHAR(80) NOT NULL,
    `entityType` VARCHAR(80) NULL,
    `entityId` VARCHAR(60) NULL,
    `description` VARCHAR(500) NOT NULL,
    `metadata` JSON NULL,
    `ipAddress` VARCHAR(60) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `activity_logs_module_createdAt_idx`(`module`, `createdAt`),
    INDEX `activity_logs_userId_idx`(`userId`),
    INDEX `activity_logs_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NULL,
    `type` ENUM('INFO', 'WARNING', 'DANGER', 'SUCCESS') NOT NULL DEFAULT 'INFO',
    `module` VARCHAR(60) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `message` VARCHAR(500) NOT NULL,
    `linkPath` VARCHAR(255) NULL,
    `isRead` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_userId_isRead_createdAt_idx`(`userId`, `isRead`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_settings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(100) NOT NULL,
    `value` JSON NOT NULL,
    `category` VARCHAR(60) NOT NULL DEFAULT 'general',
    `description` VARCHAR(255) NULL,
    `updatedBy` VARCHAR(120) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `system_settings_key_key`(`key`),
    INDEX `system_settings_category_idx`(`category`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permissionId_fkey` FOREIGN KEY (`permissionId`) REFERENCES `permissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `titik_pemeriksaan` ADD CONSTRAINT `titik_pemeriksaan_trayekId_fkey` FOREIGN KEY (`trayekId`) REFERENCES `trayek`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `armada` ADD CONSTRAINT `armada_trayekId_fkey` FOREIGN KEY (`trayekId`) REFERENCES `trayek`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `armada_kelas` ADD CONSTRAINT `armada_kelas_armadaId_fkey` FOREIGN KEY (`armadaId`) REFERENCES `armada`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `armada_kelas` ADD CONSTRAINT `armada_kelas_katalogKelasId_fkey` FOREIGN KEY (`katalogKelasId`) REFERENCES `katalog_kelas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `armada_history` ADD CONSTRAINT `armada_history_armadaId_fkey` FOREIGN KEY (`armadaId`) REFERENCES `armada`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_penumpang` ADD CONSTRAINT `report_penumpang_armadaId_fkey` FOREIGN KEY (`armadaId`) REFERENCES `armada`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_penumpang` ADD CONSTRAINT `report_penumpang_trayekId_fkey` FOREIGN KEY (`trayekId`) REFERENCES `trayek`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_penumpang` ADD CONSTRAINT `report_penumpang_katalogKelasId_fkey` FOREIGN KEY (`katalogKelasId`) REFERENCES `katalog_kelas`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_penumpang` ADD CONSTRAINT `report_penumpang_picMonitoringId_fkey` FOREIGN KEY (`picMonitoringId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_penumpang_titik` ADD CONSTRAINT `report_penumpang_titik_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `report_penumpang`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_penumpang_detail` ADD CONSTRAINT `report_penumpang_detail_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `report_penumpang`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_cctv` ADD CONSTRAINT `maintenance_cctv_armadaId_fkey` FOREIGN KEY (`armadaId`) REFERENCES `armada`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_history` ADD CONSTRAINT `maintenance_history_maintenanceId_fkey` FOREIGN KEY (`maintenanceId`) REFERENCES `maintenance_cctv`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pelanggaran` ADD CONSTRAINT `pelanggaran_armadaId_fkey` FOREIGN KEY (`armadaId`) REFERENCES `armada`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pelanggaran` ADD CONSTRAINT `pelanggaran_reportPenumpangId_fkey` FOREIGN KEY (`reportPenumpangId`) REFERENCES `report_penumpang`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pelanggaran` ADD CONSTRAINT `pelanggaran_trayekId_fkey` FOREIGN KEY (`trayekId`) REFERENCES `trayek`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pelanggaran` ADD CONSTRAINT `pelanggaran_katalogKelasId_fkey` FOREIGN KEY (`katalogKelasId`) REFERENCES `katalog_kelas`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pelanggaran` ADD CONSTRAINT `pelanggaran_picMonitoringId_fkey` FOREIGN KEY (`picMonitoringId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pelanggaran_history` ADD CONSTRAINT `pelanggaran_history_pelanggaranId_fkey` FOREIGN KEY (`pelanggaranId`) REFERENCES `pelanggaran`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_cctv` ADD CONSTRAINT `bukti_cctv_armadaId_fkey` FOREIGN KEY (`armadaId`) REFERENCES `armada`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_cctv` ADD CONSTRAINT `bukti_cctv_katalogKelasId_fkey` FOREIGN KEY (`katalogKelasId`) REFERENCES `katalog_kelas`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_cctv` ADD CONSTRAINT `bukti_cctv_picPengunggahId_fkey` FOREIGN KEY (`picPengunggahId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_cctv_files` ADD CONSTRAINT `bukti_cctv_files_buktiCctvId_fkey` FOREIGN KEY (`buktiCctvId`) REFERENCES `bukti_cctv`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_report_links` ADD CONSTRAINT `bukti_report_links_buktiCctvId_fkey` FOREIGN KEY (`buktiCctvId`) REFERENCES `bukti_cctv`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_report_links` ADD CONSTRAINT `bukti_report_links_reportPenumpangId_fkey` FOREIGN KEY (`reportPenumpangId`) REFERENCES `report_penumpang`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_pelanggaran_links` ADD CONSTRAINT `bukti_pelanggaran_links_buktiCctvId_fkey` FOREIGN KEY (`buktiCctvId`) REFERENCES `bukti_cctv`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bukti_pelanggaran_links` ADD CONSTRAINT `bukti_pelanggaran_links_pelanggaranId_fkey` FOREIGN KEY (`pelanggaranId`) REFERENCES `pelanggaran`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `public_share_tokens` ADD CONSTRAINT `public_share_tokens_buktiCctvId_fkey` FOREIGN KEY (`buktiCctvId`) REFERENCES `bukti_cctv`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `public_share_access_logs` ADD CONSTRAINT `public_share_access_logs_shareId_fkey` FOREIGN KEY (`shareId`) REFERENCES `public_share_tokens`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `upload_sessions` ADD CONSTRAINT `upload_sessions_buktiCctvId_fkey` FOREIGN KEY (`buktiCctvId`) REFERENCES `bukti_cctv`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `upload_sessions` ADD CONSTRAINT `upload_sessions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `okupansi_snapshot` ADD CONSTRAINT `okupansi_snapshot_trayekId_fkey` FOREIGN KEY (`trayekId`) REFERENCES `trayek`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

