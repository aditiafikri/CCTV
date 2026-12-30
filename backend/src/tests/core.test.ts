import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  calculateReportPenumpang,
  aggregateOccupancy,
  computeDailyGridRow,
  computeAkapGridRow,
  summarizeDailySheet,
  PESAN_INDIKASI_CCTV_GT_MANIFEST,
} from '../utils/passengerCalc';
import { generateDocCode, generateShareToken } from '../utils/codeGenerator';
import { LocalDiskStorage, validateMagicBytes, isAllowedVideo, isAllowedPdf } from '../config/storage';

describe('passengerCalc — perhitungan Report Penumpang', () => {
  it('menghitung selisih normal (0) saat loket, manifest, dan CCTV sama', () => {
    const res = calculateReportPenumpang([
      { urutan: 1, namaTitik: 'Pekanbaru', jumlahLoket: 18, jumlahManifest: 18, jumlahCctv: 18 },
      { urutan: 2, namaTitik: 'Dumai', jumlahLoket: 12, jumlahManifest: 12, jumlahCctv: 12 },
    ]);
    expect(res.totalLoket).toBe(30);
    expect(res.totalManifest).toBe(30);
    expect(res.totalCctv).toBe(30);
    expect(res.selisihCctvManifest).toBe(0);
    expect(res.selisihManifestLoket).toBe(0);
    expect(res.selisihCctvLoket).toBe(0);
    expect(res.tingkatAnomali).toBe('NORMAL');
    expect(res.indikasiPesan).toBeNull();
  });

  it('mendeteksi indikasi pelanggaran ketika CCTV > Manifest', () => {
    const res = calculateReportPenumpang([
      { urutan: 1, namaTitik: 'Pekanbaru', jumlahLoket: 16, jumlahManifest: 16, jumlahCctv: 19 },
      { urutan: 2, namaTitik: 'Dumai', jumlahLoket: 10, jumlahManifest: 10, jumlahCctv: 10 },
    ]);
    expect(res.selisihCctvManifest).toBe(3);
    expect(res.tingkatAnomali).toBe('INDIKASI_PELANGGARAN');
    expect(res.indikasiPesan).toBe(PESAN_INDIKASI_CCTV_GT_MANIFEST);
  });

  it('menandai PERLU_PEMERIKSAAN saat Manifest != Loket walau CCTV == Manifest', () => {
    const res = calculateReportPenumpang([
      { urutan: 1, namaTitik: 'Pekanbaru', jumlahLoket: 20, jumlahManifest: 18, jumlahCctv: 18 },
    ]);
    expect(res.selisihManifestLoket).toBe(-2);
    expect(res.tingkatAnomali).toBe('PERLU_PEMERIKSAAN');
  });

  it('tidak menghitung ganda titik bertanda isTransit', () => {
    const res = calculateReportPenumpang([
      { urutan: 1, namaTitik: 'Pekanbaru', isTransit: false, jumlahLoket: 18, jumlahManifest: 18, jumlahCctv: 18 },
      { urutan: 2, namaTitik: 'Jambi (Transit)', isTransit: true, jumlahLoket: 5, jumlahManifest: 5, jumlahCctv: 5 },
      { urutan: 3, namaTitik: 'Sukabumi', isTransit: false, jumlahLoket: 10, jumlahManifest: 10, jumlahCctv: 10 },
    ]);
    expect(res.totalLoket).toBe(28);
    expect(res.totalManifest).toBe(28);
    expect(res.totalCctv).toBe(28);
    expect(res.titiks.length).toBe(3);
  });
});

describe('aggregateOccupancy — Laporan Okupansi otomatis', () => {
  it('mengecualikan PERJALANAN_OFF dari total trip selesai dan tidak menggandakan transit', () => {
    const agg = aggregateOccupancy([
      {
        id: 1,
        tanggalPerjalanan: new Date(Date.UTC(2026, 11, 1)),
        armadaId: 10,
        platNomor: 'BM 7331 JU',
        namaArmada: 'CAM (LAPARTA)',
        ruteLabel: 'PKU-DUMAI',
        totalLoket: 30,
        totalManifest: 30,
        totalCctv: 33,
        selisihCctvManifest: 3,
        tingkatAnomali: 'INDIKASI_PELANGGARAN',
        statusReport: 'ADA_PELANGGARAN',
        titiks: [
          { namaTitik: 'Pekanbaru', isTransit: false, jumlahLoket: 18, jumlahManifest: 18, jumlahCctv: 21 },
          { namaTitik: 'Kandis', isTransit: true, jumlahLoket: 4, jumlahManifest: 4, jumlahCctv: 4 },
          { namaTitik: 'Dumai', isTransit: false, jumlahLoket: 12, jumlahManifest: 12, jumlahCctv: 12 },
        ],
      },
      {
        id: 2,
        tanggalPerjalanan: new Date(Date.UTC(2026, 11, 2)),
        armadaId: 11,
        platNomor: 'BM 7379 JU',
        namaArmada: 'CAM (PERINTIS)',
        ruteLabel: 'PKU-DUMAI',
        totalLoket: 0,
        totalManifest: 0,
        totalCctv: 0,
        selisihCctvManifest: 0,
        tingkatAnomali: 'NORMAL',
        statusReport: 'PERJALANAN_OFF',
        titiks: [],
      },
    ]);

    expect(agg.ringkasan.totalTrip).toBe(1);
    expect(agg.ringkasan.totalCctv).toBe(33);
    expect(agg.ringkasan.totalSelisihManifestCctv).toBe(3);
    expect(agg.ringkasanAnomali.perjalananOff).toBe(1);
    expect(agg.ringkasanAnomali.selisihPenumpang).toBe(1);
    expect(agg.rekapPerKota.find((k) => k.kota === 'Kandis')).toBeUndefined();
    expect(agg.rekapPerKota.find((k) => k.kota === 'Pekanbaru')?.totalCctv).toBe(21);
  });
});

describe('codeGenerator & token keamanan', () => {
  it('menghasilkan kode dokumen berformat prefix-YYYYMMDD-HEX', () => {
    const code = generateDocCode('RP-AKDP', new Date(Date.UTC(2026, 11, 28)));
    expect(code).toMatch(/^RP-AKDP-20261228-[0-9A-F]{6}$/);
  });

  it('menghasilkan public share token acak unik minimal 32 karakter URL-safe', () => {
    const t1 = generateShareToken(24);
    const t2 = generateShareToken(24);
    expect(t1.length).toBeGreaterThanOrEqual(32);
    expect(t1).not.toBe(t2);
    expect(t1).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe('storage & validasi file', () => {
  const tmpRoot = path.join(os.tmpdir(), `tam-storage-test-${Date.now()}`);
  const store = new LocalDiskStorage(path.join(tmpRoot, 'uploads'), path.join(tmpRoot, 'chunks'));

  beforeAll(() => {
    store.ensureDirs();
  });

  afterAll(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('validasi magic bytes PDF dan MP4 bekerja dengan benar', () => {
    expect(validateMagicBytes(Buffer.from('%PDF-1.4\n...'), 'DOKUMEN_PDF')).toBe(true);
    expect(validateMagicBytes(Buffer.from('MZ\x90\x00exe'), 'DOKUMEN_PDF')).toBe(false);
    expect(
      validateMagicBytes(Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]), 'VIDEO')
    ).toBe(true);
    expect(isAllowedVideo('video/mp4', 'rekaman.mp4')).toBe(true);
    expect(isAllowedVideo('application/x-msdownload', 'malware.exe')).toBe(false);
    expect(isAllowedPdf('application/pdf', 'manifest.pdf')).toBe(true);
  });

  it('menggabungkan chunk upload secara akurat dan memblokir path traversal', async () => {
    const uploadId = 'upl_test_123';
    const c0 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const c1 = Buffer.from('isom-chunk-2');
    await store.saveChunk(uploadId, 0, c0);
    await store.saveChunk(uploadId, 1, c1);

    const assembled = await store.assembleChunks(uploadId, 2, 'videos', '.mp4');
    expect(assembled.size).toBe(c0.length + c1.length);
    expect(await store.exists(assembled.storageKey)).toBe(true);
    expect(() => store.getAbsolutePath('../../etc/passwd')).toThrow();
  });
});

describe('computeDailyGridRow & summarizeDailySheet — mode spreadsheet AKDP', () => {
  it('Numpang & Transit tersinkronisasi dengan CCTV (Loket=9, Manifest=9, CCTV=13, Transit=4) menghasilkan selisihTanya=0 & jumlahAkhirPku=9 (ikut loket)', () => {
    const res = computeDailyGridRow({
      arahRute: 'PKU - DUMAI',
      loketVal: 9,
      manifestVal: 9,
      cctvVal: 13,
      jumlahNumpangTransit: 4,
      statusReport: 'NUMPANG_TRANSIT',
    });
    expect(res.jumlahNumpangTransit).toBe(4);
    expect(res.jumlahAkhirPku).toBe(9);
    expect(res.jumlahAkhirDumai).toBeNull();
    expect(res.selisihTanya).toBe(0);
    expect(res.tingkatAnomali).toBe('NORMAL');
    expect(res.warnaStatus).toBe('HIJAU');
  });

  it('Numpang & Transit mendeteksi sisa selisih jika CCTV lebih besar dari Manifest + Transit (MERAH)', () => {
    const res = computeDailyGridRow({
      arahRute: 'PKU - DUMAI',
      loketVal: 9,
      manifestVal: 9,
      cctvVal: 15,
      jumlahNumpangTransit: 4,
      statusReport: 'NUMPANG_TRANSIT',
    });
    expect(res.selisihTanya).toBe(2);
    expect(res.jumlahAkhirPku).toBe(9);
    expect(res.warnaStatus).toBe('MERAH');
    expect(res.tingkatAnomali).toBe('INDIKASI_PELANGGARAN');
  });

  it('Tidak Ada CCTV (Loket==Manifest -> HIJAU & selisihTanya=null walau CCTV dikirim 0; Loket!=Manifest -> KUNING)', () => {
    const ok = computeDailyGridRow({
      arahRute: 'PKU - DUMAI',
      loketVal: 18,
      manifestVal: 18,
      cctvVal: 0,
      statusReport: 'TIDAK_ADA_CCTV',
    });
    expect(ok.cctvVal).toBeNull();
    expect(ok.selisihTanya).toBeNull();
    expect(ok.jumlahAkhirPku).toBe(18);
    expect(ok.selisihCctvManifest).toBe(0);
    expect(ok.warnaStatus).toBe('HIJAU');

    const diff = computeDailyGridRow({
      arahRute: 'PKU - DUMAI',
      loketVal: 16,
      manifestVal: 18,
      cctvVal: null,
      statusReport: 'TIDAK_ADA_CCTV',
    });
    expect(diff.warnaStatus).toBe('KUNING');
  });

  it('Aturan warna MERAH untuk Tidak Ada SJ, Tanpa Keterangan, dan kelebihan CCTV tanpa keterangan; PUTIH untuk Off', () => {
    expect(
      computeDailyGridRow({ arahRute: 'PKU - DUMAI', loketVal: 10, manifestVal: 10, cctvVal: 10, statusReport: 'TIDAK_ADA_SJ' }).warnaStatus
    ).toBe('MERAH');
    expect(
      computeDailyGridRow({ arahRute: 'PKU - DUMAI', loketVal: 10, manifestVal: 10, cctvVal: 10, statusReport: 'TIDAK_ADA_KETERANGAN' }).warnaStatus
    ).toBe('MERAH');
    expect(
      computeDailyGridRow({ arahRute: 'PKU - DUMAI', loketVal: 10, manifestVal: 10, cctvVal: 12, statusReport: 'BELUM_DIPERIKSA' }).warnaStatus
    ).toBe('MERAH');
    expect(
      computeDailyGridRow({ arahRute: 'PKU - DUMAI', loketVal: null, manifestVal: null, cctvVal: null, statusReport: 'PERJALANAN_OFF' }).warnaStatus
    ).toBe('PUTIH');
  });

  it('Jumlah Akhir mengikuti LOKET (Loket=12, Manifest=14, CCTV=14 -> 12; Loket=null, Manifest=7 -> 7)', () => {
    const r1 = computeDailyGridRow({
      arahRute: 'PKU - DUMAI',
      loketVal: 12,
      manifestVal: 14,
      cctvVal: 14,
      statusReport: 'OKE',
    });
    expect(r1.jumlahAkhirPku).toBe(12);

    const r2 = computeDailyGridRow({
      arahRute: 'DUMAI - PKU',
      loketVal: null,
      manifestVal: 7,
      cctvVal: null,
      statusReport: 'BELUM_DIPERIKSA',
    });
    expect(r2.jumlahAkhirDumai).toBe(7);
  });

  it('Manifest Belum Fix (Loket=9, Manifest=10, CCTV=9) menghasilkan jumlahAkhirPku=9, warna KUNING & selisih manifest vs CCTV = 1', () => {
    const row = computeDailyGridRow({
      arahRute: 'PKU - DUMAI',
      loketVal: 9,
      manifestVal: 10,
      cctvVal: 9,
      statusReport: 'MANIFEST_BELUM_FIX',
    });
    expect(row.jumlahAkhirPku).toBe(9);
    expect(row.warnaStatus).toBe('KUNING');

    const sum = summarizeDailySheet([
      {
        armadaId: 1,
        platNomor: 'BM 7791 TU',
        namaArmada: 'CAM (TANTAHARA)',
        arahRute: 'PKU - DUMAI',
        manifestVal: row.manifestVal,
        jumlahAkhirPku: row.jumlahAkhirPku,
        jumlahAkhirDumai: row.jumlahAkhirDumai,
        statusReport: 'MANIFEST_BELUM_FIX',
      },
    ]);
    expect(sum.jumlahDataPkuDumai).toBe(1);
    expect(sum.manifestPku).toBe(10);
    expect(sum.jumlahAkhirPku).toBe(9);
    expect(sum.selisihManifestCctvPku).toBe(1);
    expect(sum.ringkasanStatus.manifestBelumFix).toBe(1);
  });
});

describe('computeAkapGridRow — perhitungan 6 titik CCTV AKAP', () => {
  const basePoints = (vals: (number | null)[]) =>
    ['JKT', 'MERAK', 'ITERA', 'PLM', 'JMB', 'RIAU'].map((kode, idx) => ({
      urutan: idx + 1,
      kodeTitik: kode,
      namaTitik: kode,
      jumlahCctv: vals[idx],
    }));

  it('semua 6 titik sama dengan manifest (15) -> selisih 0, HIJAU, NORMAL, titiks=6', () => {
    const res = computeAkapGridRow({
      arahRute: 'BANDUNG - PKU',
      manifestVal: 15,
      checkpoints: basePoints([15, 15, 15, 15, 15, 15]),
      statusReport: 'OKE',
    });
    expect(res.selisihTanya).toBe(0);
    expect(res.warnaStatus).toBe('HIJAU');
    expect(res.tingkatAnomali).toBe('NORMAL');
    expect(res.titiks.length).toBe(6);
    expect(res.jumlahAkhirPku).toBe(15);
  });

  it('lonjakan di tengah rute (15,15,17,17,15,15 vs manifest 15) -> selisih 2, MERAH, INDIKASI_PELANGGARAN', () => {
    const res = computeAkapGridRow({
      arahRute: 'BANDUNG - PKU',
      manifestVal: 15,
      checkpoints: basePoints([15, 15, 17, 17, 15, 15]),
      statusReport: 'OKE',
    });
    expect(res.cctvVal).toBe(17);
    expect(res.selisihTanya).toBe(2);
    expect(res.warnaStatus).toBe('MERAH');
    expect(res.tingkatAnomali).toBe('INDIKASI_PELANGGARAN');
  });

  it('NUMPANG_TRANSIT dengan jumlahNumpangTransit=2 dan titik 17 vs manifest 15 -> selisih 0, HIJAU', () => {
    const res = computeAkapGridRow({
      arahRute: 'BANDUNG - PKU',
      manifestVal: 15,
      checkpoints: basePoints([17, 17, 17, 17, 17, 17]),
      jumlahNumpangTransit: 2,
      statusReport: 'NUMPANG_TRANSIT',
    });
    expect(res.selisihTanya).toBe(0);
    expect(res.warnaStatus).toBe('HIJAU');
    expect(res.tingkatAnomali).toBe('NORMAL');
  });

  it('TIDAK_ADA_CCTV -> cctvVal null, selisihTanya null, HIJAU jika manifest terisi', () => {
    const res = computeAkapGridRow({
      arahRute: 'PKU - BANDUNG',
      manifestVal: 20,
      checkpoints: basePoints([20, 20, 20, 20, 20, 20]),
      statusReport: 'TIDAK_ADA_CCTV',
    });
    expect(res.cctvVal).toBeNull();
    expect(res.selisihTanya).toBeNull();
    expect(res.warnaStatus).toBe('HIJAU');
    expect(res.jumlahAkhirPku).toBe(20);
  });
});
