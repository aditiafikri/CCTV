-- Incremental Migration: Tambah namaSopir (Supir Batangan) di armada & jumlahNumpangTransit di report_penumpang
ALTER TABLE `armada`
  ADD COLUMN `namaSopir` VARCHAR(120) NULL;

ALTER TABLE `report_penumpang`
  ADD COLUMN `jumlahNumpangTransit` INTEGER NULL;
