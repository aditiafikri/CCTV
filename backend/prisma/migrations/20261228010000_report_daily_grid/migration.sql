-- Incremental Migration: Kolom Input Harian Spreadsheet-Style pada report_penumpang
ALTER TABLE `report_penumpang`
  ADD COLUMN `slotUrutan` INTEGER NULL,
  ADD COLUMN `arahRute` VARCHAR(40) NULL,
  ADD COLUMN `warnaStatus` VARCHAR(20) NOT NULL DEFAULT 'PUTIH',
  ADD COLUMN `loketVal` INTEGER NULL,
  ADD COLUMN `manifestVal` INTEGER NULL,
  ADD COLUMN `cctvVal` INTEGER NULL,
  ADD COLUMN `selisihTanya` INTEGER NULL,
  ADD COLUMN `jumlahAkhirPku` INTEGER NULL,
  ADD COLUMN `jumlahAkhirDumai` INTEGER NULL;

CREATE INDEX `report_penumpang_tanggal_slot_idx` ON `report_penumpang`(`jenisTrayek`, `tanggalPerjalanan`, `slotUrutan`);
