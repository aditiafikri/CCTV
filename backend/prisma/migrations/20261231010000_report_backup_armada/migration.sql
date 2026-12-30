-- Incremental Migration: Izinkan armadaId NULL dan tambah kolom Armada Backup pada report_penumpang
ALTER TABLE `report_penumpang`
  MODIFY COLUMN `armadaId` INTEGER NULL,
  ADD COLUMN `isBackupArmada` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `backupArmadaLabel` VARCHAR(150) NULL;
