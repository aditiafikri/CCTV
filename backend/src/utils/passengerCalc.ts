export interface TitikInput {
  urutan: number;
  namaTitik: string;
  kodeTitik?: string | null;
  isTransit?: boolean;
  jumlahLoket: number;
  jumlahManifest: number;
  jumlahCctv: number;
  keterangan?: string | null;
}

export interface CalculatedTitik extends TitikInput {
  isTransit: boolean;
  selisihCctvManifest: number;
  selisihManifestLoket: number;
  selisihCctvLoket: number;
}

export type TingkatAnomaliCalc = 'NORMAL' | 'PERLU_PEMERIKSAAN' | 'INDIKASI_PELANGGARAN';

export interface ReportCalculationResult {
  titiks: CalculatedTitik[];
  totalLoket: number;
  totalManifest: number;
  totalCctv: number;
  selisihCctvManifest: number;
  selisihManifestLoket: number;
  selisihCctvLoket: number;
  tingkatAnomali: TingkatAnomaliCalc;
  indikasiPesan: string | null;
  hasAnyMismatch: boolean;
}

export const PESAN_INDIKASI_CCTV_GT_MANIFEST =
  'INDIKASI PENUMPANG TIDAK TERCATAT DALAM MANIFEST.';
export const PESAN_PERLU_PEMERIKSAAN =
  'Ditemukan perbedaan data loket, manifest, atau CCTV. Harap verifikasi operator.';

/**
 * Menghitung seluruh selisih per titik dan total perjalanan tanpa menghitung ganda titik transit.
 */
export function calculateReportPenumpang(
  rawTitiks: TitikInput[],
  statusReport?: string
): ReportCalculationResult {
  const titiks: CalculatedTitik[] = rawTitiks
    .slice()
    .sort((a, b) => a.urutan - b.urutan)
    .map((t) => {
      const loket = Math.max(0, Math.floor(Number(t.jumlahLoket) || 0));
      const manifest = Math.max(0, Math.floor(Number(t.jumlahManifest) || 0));
      const cctv = Math.max(0, Math.floor(Number(t.jumlahCctv) || 0));
      return {
        ...t,
        isTransit: Boolean(t.isTransit),
        jumlahLoket: loket,
        jumlahManifest: manifest,
        jumlahCctv: cctv,
        selisihCctvManifest: cctv - manifest,
        selisihManifestLoket: manifest - loket,
        selisihCctvLoket: cctv - loket,
      };
    });

  // Hindari penghitungan ganda penumpang akibat perpindahan/transit
  const counted = titiks.filter((t) => !t.isTransit);
  const source = counted.length > 0 ? counted : titiks;

  const totalLoket = source.reduce((acc, t) => acc + t.jumlahLoket, 0);
  const totalManifest = source.reduce((acc, t) => acc + t.jumlahManifest, 0);
  const totalCctv = source.reduce((acc, t) => acc + t.jumlahCctv, 0);

  const selisihCctvManifest = totalCctv - totalManifest;
  const selisihManifestLoket = totalManifest - totalLoket;
  const selisihCctvLoket = totalCctv - totalLoket;

  const anyTitikCctvGtManifest = source.some((t) => t.selisihCctvManifest > 0);
  const anyTitikMismatch = source.some(
    (t) =>
      t.selisihCctvManifest !== 0 ||
      t.selisihManifestLoket !== 0 ||
      t.selisihCctvLoket !== 0
  );

  let tingkatAnomali: TingkatAnomaliCalc = 'NORMAL';
  let indikasiPesan: string | null = null;

  if (
    statusReport === 'ADA_PELANGGARAN' ||
    selisihCctvManifest > 0 ||
    anyTitikCctvGtManifest
  ) {
    tingkatAnomali = 'INDIKASI_PELANGGARAN';
    indikasiPesan = PESAN_INDIKASI_CCTV_GT_MANIFEST;
  } else if (
    statusReport &&
    ['TIDAK_ADA_SJ', 'TIDAK_ADA_CCTV', 'MANIFEST_BELUM_FIX', 'TIDAK_ADA_KETERANGAN', 'PERLU_INVESTIGASI'].includes(
      statusReport
    )
  ) {
    tingkatAnomali = 'PERLU_PEMERIKSAAN';
    indikasiPesan = PESAN_PERLU_PEMERIKSAAN;
  } else if (
    selisihCctvManifest !== 0 ||
    selisihManifestLoket !== 0 ||
    selisihCctvLoket !== 0 ||
    anyTitikMismatch
  ) {
    tingkatAnomali = 'PERLU_PEMERIKSAAN';
    indikasiPesan = PESAN_PERLU_PEMERIKSAAN;
  }

  return {
    titiks,
    totalLoket,
    totalManifest,
    totalCctv,
    selisihCctvManifest,
    selisihManifestLoket,
    selisihCctvLoket,
    tingkatAnomali,
    indikasiPesan,
    hasAnyMismatch: anyTitikMismatch || selisihCctvManifest !== 0 || selisihManifestLoket !== 0,
  };
}

export function interpretSelisihCctvManifest(selisih: number): string {
  if (selisih === 0) return 'Sesuai';
  if (selisih > 0) return `CCTV lebih banyak +${selisih} dari Manifest`;
  return `CCTV lebih sedikit ${selisih} dari Manifest`;
}

export interface OccupancyReportRow {
  id: number;
  tanggalPerjalanan: Date;
  armadaId: number;
  platNomor: string;
  namaArmada: string;
  ruteLabel: string;
  seriKode?: string | null;
  kapasitasKursi?: number | null;
  totalLoket: number;
  totalManifest: number;
  totalCctv: number;
  selisihCctvManifest: number;
  tingkatAnomali: TingkatAnomaliCalc;
  statusReport: string;
  titiks: {
    namaTitik: string;
    isTransit: boolean;
    jumlahLoket: number;
    jumlahManifest: number;
    jumlahCctv: number;
  }[];
}

export function aggregateOccupancy(reports: OccupancyReportRow[]) {
  const validTrips = reports.filter((r) => r.statusReport !== 'PERJALANAN_OFF');
  const seenTripIds = new Set<number>();

  let totalLoket = 0;
  let totalManifest = 0;
  let totalCctv = 0;
  let totalKapasitasKursi = 0;
  let totalTripSesuai = 0;
  let totalTripAnomali = 0;
  let totalTripBelumDiperiksa = 0;

  const kotaMap = new Map<string, { kota: string; totalLoket: number; totalManifest: number; totalCctv: number; selisih: number }>();
  const platMap = new Map<
    string,
    {
      armadaId: number;
      platNomor: string;
      namaArmada: string;
      rute: string;
      seriKode: string | null;
      kapasitasKursi: number;
      jumlahTrip: number;
      totalLoket: number;
      totalManifest: number;
      totalCctv: number;
      selisih: number;
    }
  >();
  const ruteMap = new Map<string, { rute: string; jumlahTrip: number; totalManifest: number; totalCctv: number }>();
  const monthMap = new Map<string, { periode: string; sortKey: string; manifest: number; cctv: number; loket: number; anomali: number }>();

  const anomaliCounts = {
    manifestBelumFix: 0,
    tidakAdaSuratJalan: 0,
    tidakAdaKeterangan: 0,
    perjalananOff: 0,
    tidakAdaCctv: 0,
    selisihPenumpang: 0,
    tripBelumSelesai: 0,
  };

  for (const r of reports) {
    if (seenTripIds.has(r.id)) continue;
    seenTripIds.add(r.id);

    if (r.statusReport === 'MANIFEST_BELUM_FIX') anomaliCounts.manifestBelumFix++;
    if (r.statusReport === 'TIDAK_ADA_SJ') anomaliCounts.tidakAdaSuratJalan++;
    if (r.statusReport === 'TIDAK_ADA_KETERANGAN') anomaliCounts.tidakAdaKeterangan++;
    if (r.statusReport === 'PERJALANAN_OFF') anomaliCounts.perjalananOff++;
    if (r.statusReport === 'TIDAK_ADA_CCTV') anomaliCounts.tidakAdaCctv++;
    if (r.selisihCctvManifest !== 0) anomaliCounts.selisihPenumpang++;
    if (['BELUM_DIPERIKSA', 'SEDANG_DIPERIKSA', 'PERLU_INVESTIGASI'].includes(r.statusReport)) {
      anomaliCounts.tripBelumSelesai++;
    }

    const d = new Date(r.tanggalPerjalanan);
    const sortKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('id-ID', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const mEntry = monthMap.get(sortKey) || { periode: label, sortKey, manifest: 0, cctv: 0, loket: 0, anomali: 0 };
    if (r.statusReport !== 'PERJALANAN_OFF') {
      mEntry.manifest += r.totalManifest;
      mEntry.cctv += r.totalCctv;
      mEntry.loket += r.totalLoket;
    }
    if (r.tingkatAnomali !== 'NORMAL') {
      mEntry.anomali += 1;
    }
    monthMap.set(sortKey, mEntry);

    if (r.statusReport === 'PERJALANAN_OFF') continue;

    const seats = r.kapasitasKursi && r.kapasitasKursi > 0 ? r.kapasitasKursi : 32;
    totalLoket += r.totalLoket;
    totalManifest += r.totalManifest;
    totalCctv += r.totalCctv;
    totalKapasitasKursi += seats;

    if (r.statusReport === 'BELUM_DIPERIKSA') {
      totalTripBelumDiperiksa++;
    } else if (r.tingkatAnomali === 'NORMAL') {
      totalTripSesuai++;
    } else {
      totalTripAnomali++;
    }

    // Rekap per kota/titik (hindari transit ganda)
    const seenTitikInTrip = new Set<string>();
    for (const t of r.titiks) {
      if (t.isTransit) continue;
      const key = t.namaTitik.trim().toUpperCase();
      if (seenTitikInTrip.has(key)) continue;
      seenTitikInTrip.add(key);

      const cur = kotaMap.get(key) || {
        kota: t.namaTitik.trim(),
        totalLoket: 0,
        totalManifest: 0,
        totalCctv: 0,
        selisih: 0,
      };
      cur.totalLoket += t.jumlahLoket;
      cur.totalManifest += t.jumlahManifest;
      cur.totalCctv += t.jumlahCctv;
      cur.selisih = cur.totalCctv - cur.totalManifest;
      kotaMap.set(key, cur);
    }

    // Rekap per plat nomor
    const pKey = r.platNomor;
    const pCur = platMap.get(pKey) || {
      armadaId: r.armadaId,
      platNomor: r.platNomor,
      namaArmada: r.namaArmada,
      rute: r.ruteLabel,
      seriKode: r.seriKode ?? null,
      kapasitasKursi: seats,
      jumlahTrip: 0,
      totalLoket: 0,
      totalManifest: 0,
      totalCctv: 0,
      selisih: 0,
    };
    pCur.jumlahTrip += 1;
    pCur.totalLoket += r.totalLoket;
    pCur.totalManifest += r.totalManifest;
    pCur.totalCctv += r.totalCctv;
    pCur.selisih = pCur.totalCctv - pCur.totalManifest;
    platMap.set(pKey, pCur);

    // Rekap per rute
    const rCur = ruteMap.get(r.ruteLabel) || {
      rute: r.ruteLabel,
      jumlahTrip: 0,
      totalManifest: 0,
      totalCctv: 0,
    };
    rCur.jumlahTrip += 1;
    rCur.totalManifest += r.totalManifest;
    rCur.totalCctv += r.totalCctv;
    ruteMap.set(r.ruteLabel, rCur);
  }

  const rekapPerPlat = Array.from(platMap.values())
    .map((p) => {
      const seatCapTotal = p.jumlahTrip * p.kapasitasKursi;
      return {
        ...p,
        rataRataPnp: p.jumlahTrip > 0 ? Number((p.totalCctv / p.jumlahTrip).toFixed(1)) : 0,
        okupansiPersen: seatCapTotal > 0 ? Number(((p.totalCctv / seatCapTotal) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.jumlahTrip - a.jumlahTrip);

  const topArmadaSelisih = rekapPerPlat
    .filter((p) => p.selisih > 0)
    .sort((a, b) => b.selisih - a.selisih)
    .slice(0, 5);

  const totalTripAktif = validTrips.length;

  return {
    ringkasan: {
      totalTrip: totalTripAktif,
      totalTripTermasukOff: reports.length,
      totalCctv,
      totalManifest,
      totalLoket,
      totalKapasitasKursi,
      rataRataPenumpangPerTrip: totalTripAktif > 0 ? Number((totalCctv / totalTripAktif).toFixed(1)) : 0,
      okupansiPersen: totalKapasitasKursi > 0 ? Number(((totalCctv / totalKapasitasKursi) * 100).toFixed(1)) : 0,
      tingkatKepatuhanPersen: totalTripAktif > 0 ? Number(((totalTripSesuai / totalTripAktif) * 100).toFixed(1)) : 0,
      totalSelisihManifestCctv: totalCctv - totalManifest,
      totalTripSesuai,
      totalTripAnomali,
      totalTripBelumDiperiksa,
    },
    rekapPerKota: Array.from(kotaMap.values()).sort((a, b) => b.totalCctv - a.totalCctv),
    rekapPerPlat,
    topArmadaSelisih,
    rekapPerRute: Array.from(ruteMap.values()).sort((a, b) => b.totalCctv - a.totalCctv),
    ringkasanAnomali: anomaliCounts,
    trenBulanan: Array.from(monthMap.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey)),
  };
}

// =========================================================
// KALKULASI MODE INPUT HARIAN SPREADSHEET-STYLE (AKDP/AKAP)
// =========================================================

export type WarnaStatus = 'HIJAU' | 'KUNING' | 'MERAH' | 'PUTIH';

export interface DailyGridRowInput {
  id?: number | null;
  slotUrutan?: number | null;
  armadaId?: number | null;
  arahRute?: string | null;
  namaSopir?: string | null;
  jamKeberangkatan?: string | null;
  loketVal?: number | null;
  manifestVal?: number | null;
  cctvVal?: number | null;
  selisihTanya?: number | null;
  jumlahNumpangTransit?: number | null;
  jumlahAkhirPku?: number | null;
  jumlahAkhirDumai?: number | null;
  statusReport?: string | null;
  warnaStatus?: WarnaStatus | null;
  manualColor?: boolean;
  catatan?: string | null;
}

export function deriveWarnaStatus(
  statusReport?: string | null,
  loket: number | null = null,
  manifest: number | null = null,
  effectiveDiff: number | null = null
): WarnaStatus {
  const hasExcessCctv = effectiveDiff !== null && effectiveDiff > 0;
  const loketMatchManifest = loket !== null && manifest !== null && loket === manifest;

  // MERAH: Tidak Ada SJ, Tanpa Keterangan, Ada Pelanggaran, atau penumpang CCTV berlebih tanpa penjelasan
  if (
    statusReport === 'ADA_PELANGGARAN' ||
    statusReport === 'TIDAK_ADA_SJ' ||
    statusReport === 'TIDAK_ADA_KETERANGAN' ||
    hasExcessCctv
  ) {
    return 'MERAH';
  }

  // PUTIH: Off atau belum diperiksa (tanpa kelebihan CCTV)
  if (!statusReport || statusReport === 'PERJALANAN_OFF' || statusReport === 'BELUM_DIPERIKSA') {
    return 'PUTIH';
  }

  // KUNING: Manifest Belum Fix / Perlu Investigasi / Sedang Diperiksa
  if (
    statusReport === 'MANIFEST_BELUM_FIX' ||
    statusReport === 'PERLU_INVESTIGASI' ||
    statusReport === 'SEDANG_DIPERIKSA'
  ) {
    return 'KUNING';
  }

  // TIDAK_ADA_CCTV: HIJAU hanya jika loket dan manifest sesuai, selain itu KUNING
  if (statusReport === 'TIDAK_ADA_CCTV') {
    return loketMatchManifest ? 'HIJAU' : 'KUNING';
  }

  // NUMPANG_TRANSIT: HIJAU jika loket == manifest dan sinkron dg CCTV
  if (statusReport === 'NUMPANG_TRANSIT') {
    return loketMatchManifest && (effectiveDiff === null || effectiveDiff === 0) ? 'HIJAU' : 'KUNING';
  }

  // OKE / SELESAI
  if (statusReport === 'OKE' || statusReport === 'SELESAI') {
    const loketOk = loket === null || manifest === null || loket === manifest;
    const cctvOk = effectiveDiff === null || effectiveDiff === 0;
    return loketOk && cctvOk ? 'HIJAU' : 'KUNING';
  }

  return 'PUTIH';
}

function toNullableInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.floor(n));
}

/**
 * Menghitung satu baris spreadsheet harian mengikuti aturan PO TAM:
 * - Jumlah Akhir mengikuti LOKET (fallback ke manifest / cctv bila loket kosong; null saat Perjalanan Off).
 * - Ketika Numpang & Transit: kolom "?" menyinkronkan CCTV dengan Manifest + jumlahNumpangTransit.
 * - Ketika Tidak Ada CCTV: cctvVal & selisihTanya = null (bukan 0) agar tidak memunculkan selisih negatif palsu.
 * - Warna Status otomatis:
 *   HIJAU  = Oke / Numpang & Transit sesuai / Tidak Ada CCTV dengan Loket == Manifest
 *   KUNING = Manifest Belum Fix / ketidaksesuaian yang perlu pengecekan
 *   MERAH  = Tidak Ada SJ / Tanpa Keterangan / Ada Pelanggaran / CCTV berlebih tanpa keterangan
 *   PUTIH  = Belum diperiksa / Off
 */
export function computeDailyGridRow(input: DailyGridRowInput) {
  const status = input.statusReport || 'BELUM_DIPERIKSA';
  const arah = (input.arahRute || 'PKU - DUMAI').toUpperCase().trim();
  const loket = toNullableInt(input.loketVal);
  const manifest = toNullableInt(input.manifestVal);
  const cctv = status === 'TIDAK_ADA_CCTV' ? null : toNullableInt(input.cctvVal);
  const transitCount = status === 'NUMPANG_TRANSIT' ? toNullableInt(input.jumlahNumpangTransit) : null;

  const effectiveDiff =
    cctv !== null && manifest !== null ? cctv - manifest - (transitCount ?? 0) : null;

  // Hitung kolom "?"
  let selisihTanya: number | null = null;
  if (status === 'TIDAK_ADA_CCTV') {
    selisihTanya = null;
  } else if (input.selisihTanya !== undefined && input.selisihTanya !== null && String(input.selisihTanya) !== '') {
    const parsed = Number(input.selisihTanya);
    selisihTanya = Number.isFinite(parsed) ? Math.floor(parsed) : null;
  } else if (effectiveDiff !== null) {
    selisihTanya = effectiveDiff;
  }

  // Hitung Jumlah Akhir — mengikuti data LOKET
  let jumlahAkhir: number | null = null;
  if (status === 'PERJALANAN_OFF') {
    jumlahAkhir = null;
  } else {
    jumlahAkhir = loket ?? manifest ?? cctv ?? null;
  }

  const isDumaiOrigin = arah.startsWith('DUMAI');
  const isPkuOrigin = !isDumaiOrigin;

  const manualPku = toNullableInt(input.jumlahAkhirPku);
  const manualDumai = toNullableInt(input.jumlahAkhirDumai);

  const jumlahAkhirPku = isPkuOrigin ? (manualPku ?? jumlahAkhir) : null;
  const jumlahAkhirDumai = isDumaiOrigin ? (manualDumai ?? jumlahAkhir) : null;

  const autoWarna = deriveWarnaStatus(status, loket, manifest, effectiveDiff);
  const warnaStatus: WarnaStatus =
    input.manualColor && input.warnaStatus
      ? input.warnaStatus
      : autoWarna;

  // Hitung tingkat anomali selaras dengan warna status
  let tingkatAnomali: TingkatAnomaliCalc = 'NORMAL';
  let indikasiPesan: string | null = null;

  if (autoWarna === 'MERAH') {
    tingkatAnomali = 'INDIKASI_PELANGGARAN';
    indikasiPesan =
      status === 'TIDAK_ADA_SJ'
        ? 'Tidak Ada Surat Jalan (masuk kategori pelanggaran).'
        : status === 'TIDAK_ADA_KETERANGAN'
        ? 'Tanpa Keterangan (masuk kategori pelanggaran).'
        : PESAN_INDIKASI_CCTV_GT_MANIFEST;
  } else if (autoWarna === 'KUNING') {
    tingkatAnomali = 'PERLU_PEMERIKSAAN';
    indikasiPesan = PESAN_PERLU_PEMERIKSAAN;
  }

  // Nilai agregat untuk kompatibilitas modul Okupansi & Dashboard
  const totalLoket = loket ?? 0;
  const totalManifest = manifest ?? 0;
  const totalCctv = cctv ?? (status === 'PERJALANAN_OFF' ? 0 : jumlahAkhir ?? 0);

  return {
    arahRute: arah,
    loketVal: loket,
    manifestVal: manifest,
    cctvVal: cctv,
    selisihTanya,
    jumlahNumpangTransit: transitCount,
    jumlahAkhirPku,
    jumlahAkhirDumai,
    warnaStatus,
    tingkatAnomali,
    indikasiPesan,
    totalLoket,
    totalManifest,
    totalCctv,
    selisihCctvManifest: effectiveDiff ?? 0,
    selisihManifestLoket: (manifest !== null && loket !== null) ? manifest - loket : 0,
    selisihCctvLoket: (cctv !== null && loket !== null) ? cctv - loket : 0,
    checkpointNama: isDumaiOrigin ? 'Dumai' : 'Pekanbaru',
  };
}

export interface DailySummaryRow {
  armadaId?: number | null;
  platNomor?: string | null;
  namaArmada?: string | null;
  arahRute?: string | null;
  manifestVal?: number | null;
  jumlahAkhirPku?: number | null;
  jumlahAkhirDumai?: number | null;
  statusReport?: string | null;
}

export function summarizeDailySheet(rows: DailySummaryRow[]) {
  let jumlahDataPkuDumai = 0;
  let jumlahDataDumaiPku = 0;
  let jumlahAkhirPku = 0;
  let jumlahAkhirDumai = 0;
  let manifestPku = 0;
  let manifestDumai = 0;

  const tripMap = new Map<string, { armadaId: number | null; platNomor: string; namaArmada: string; jumlahTrip: number }>();
  const ringkasanStatus = {
    manifestBelumFix: 0,
    tidakAdaSuratJalan: 0,
    tidakAdaKeterangan: 0,
    perjalananOff: 0,
    tidakAdaCctv: 0,
    numpangTransit: 0,
    oke: 0,
    adaPelanggaran: 0,
  };

  for (const r of rows) {
    const arah = (r.arahRute || '').toUpperCase().trim();
    const isDumai = arah.startsWith('DUMAI');
    const isPku = arah.startsWith('PKU');

    if (r.statusReport !== 'PERJALANAN_OFF') {
      if (isPku) {
        jumlahDataPkuDumai++;
        manifestPku += Number(r.manifestVal) || 0;
      } else if (isDumai) {
        jumlahDataDumaiPku++;
        manifestDumai += Number(r.manifestVal) || 0;
      }
      jumlahAkhirPku += Number(r.jumlahAkhirPku) || 0;
      jumlahAkhirDumai += Number(r.jumlahAkhirDumai) || 0;
    }

    if (r.platNomor && r.statusReport !== 'PERJALANAN_OFF') {
      const key = r.platNomor;
      const cur = tripMap.get(key) || {
        armadaId: r.armadaId ?? null,
        platNomor: r.platNomor,
        namaArmada: r.namaArmada || '',
        jumlahTrip: 0,
      };
      cur.jumlahTrip += 1;
      tripMap.set(key, cur);
    }

    switch (r.statusReport) {
      case 'MANIFEST_BELUM_FIX':
        ringkasanStatus.manifestBelumFix++;
        break;
      case 'TIDAK_ADA_SJ':
        ringkasanStatus.tidakAdaSuratJalan++;
        break;
      case 'TIDAK_ADA_KETERANGAN':
        ringkasanStatus.tidakAdaKeterangan++;
        break;
      case 'PERJALANAN_OFF':
        ringkasanStatus.perjalananOff++;
        break;
      case 'TIDAK_ADA_CCTV':
        ringkasanStatus.tidakAdaCctv++;
        break;
      case 'NUMPANG_TRANSIT':
        ringkasanStatus.numpangTransit++;
        break;
      case 'OKE':
      case 'SELESAI':
        ringkasanStatus.oke++;
        break;
      case 'ADA_PELANGGARAN':
        ringkasanStatus.adaPelanggaran++;
        break;
    }
  }

  return {
    jumlahDataPkuDumai,
    jumlahDataDumaiPku,
    jumlahAkhirPku,
    jumlahAkhirDumai,
    manifestPku,
    manifestDumai,
    selisihManifestCctvPku: manifestPku - jumlahAkhirPku,
    selisihManifestCctvDumai: manifestDumai - jumlahAkhirDumai,
    tripPerPlat: Array.from(tripMap.values()).sort((a, b) => b.jumlahTrip - a.jumlahTrip || a.platNomor.localeCompare(b.platNomor)),
    ringkasanStatus,
  };
}

// =========================================================
// AKAP MULTI-CHECKPOINT DAILY GRID CALCULATION
// =========================================================

export interface AkapCheckpointInput {
  urutan: number;
  kodeTitik: string;
  namaTitik: string;
  jumlahCctv?: number | '' | null;
}

export interface AkapGridRowInput {
  arahRute?: string | null;
  manifestVal?: number | '' | null;
  checkpoints?: AkapCheckpointInput[];
  selisihTanya?: number | '' | null;
  jumlahNumpangTransit?: number | '' | null;
  jumlahAkhir?: number | '' | null;
  statusReport?: string | null;
  warnaStatus?: WarnaStatus | null;
  manualColor?: boolean;
}

function deriveAkapWarnaStatus(
  statusReport: string,
  manifest: number | null,
  effectiveDiff: number | null
): WarnaStatus {
  if (statusReport === 'PERJALANAN_OFF' || statusReport === 'BELUM_DIPERIKSA') {
    return 'PUTIH';
  }
  if (
    statusReport === 'TIDAK_ADA_SJ' ||
    statusReport === 'TIDAK_ADA_KETERANGAN' ||
    statusReport === 'ADA_PELANGGARAN'
  ) {
    return 'MERAH';
  }
  if (statusReport === 'MANIFEST_BELUM_FIX' || statusReport === 'PERLU_INVESTIGASI' || statusReport === 'SEDANG_DIPERIKSA') {
    return 'KUNING';
  }
  if (statusReport === 'TIDAK_ADA_CCTV') {
    return manifest !== null ? 'HIJAU' : 'KUNING';
  }
  if (effectiveDiff !== null && effectiveDiff > 0) {
    return 'MERAH';
  }
  if (effectiveDiff !== null && effectiveDiff < 0) {
    return 'KUNING';
  }
  if (statusReport === 'OKE' || statusReport === 'SELESAI' || statusReport === 'NUMPANG_TRANSIT') {
    return 'HIJAU';
  }
  return 'PUTIH';
}

export function computeAkapGridRow(input: AkapGridRowInput) {
  const status = input.statusReport || 'BELUM_DIPERIKSA';
  const arahRute = (input.arahRute || 'BANDUNG - PKU').toUpperCase().trim();
  const manifest = toNullableInt(input.manifestVal);
  const transitCount = status === 'NUMPANG_TRANSIT' ? toNullableInt(input.jumlahNumpangTransit) : null;

  const sortedCheckpoints = (input.checkpoints || [])
    .slice()
    .sort((a, b) => a.urutan - b.urutan)
    .map((c, idx) => ({
      urutan: c.urutan || idx + 1,
      kodeTitik: c.kodeTitik.trim().toUpperCase(),
      namaTitik: c.namaTitik.trim(),
      jumlahCctv: status === 'TIDAK_ADA_CCTV' ? null : toNullableInt(c.jumlahCctv),
    }));

  const filledVals = sortedCheckpoints
    .map((c) => c.jumlahCctv)
    .filter((v): v is number => v !== null);
  const maxCctv = filledVals.length > 0 ? Math.max(...filledVals) : null;

  const effectiveDiff =
    maxCctv !== null && manifest !== null ? maxCctv - manifest - (transitCount ?? 0) : null;

  let selisihTanya: number | null = null;
  if (status === 'TIDAK_ADA_CCTV') {
    selisihTanya = null;
  } else if (input.selisihTanya !== undefined && input.selisihTanya !== null && String(input.selisihTanya) !== '') {
    const parsed = Number(input.selisihTanya);
    selisihTanya = Number.isFinite(parsed) ? Math.floor(parsed) : null;
  } else if (effectiveDiff !== null) {
    selisihTanya = effectiveDiff;
  }

  const manualAkhir = toNullableInt(input.jumlahAkhir);
  const jumlahAkhir = status === 'PERJALANAN_OFF' ? null : (manualAkhir ?? manifest ?? maxCctv ?? null);

  const autoWarna = deriveAkapWarnaStatus(status, manifest, effectiveDiff);
  const warnaStatus: WarnaStatus =
    input.manualColor && input.warnaStatus ? input.warnaStatus : autoWarna;

  let tingkatAnomali: TingkatAnomaliCalc = 'NORMAL';
  let indikasiPesan: string | null = null;

  if (autoWarna === 'MERAH') {
    tingkatAnomali = 'INDIKASI_PELANGGARAN';
    indikasiPesan =
      status === 'TIDAK_ADA_SJ'
        ? 'Tidak Ada Surat Jalan (masuk kategori pelanggaran).'
        : status === 'TIDAK_ADA_KETERANGAN'
        ? 'Tanpa Keterangan (masuk kategori pelanggaran).'
        : PESAN_INDIKASI_CCTV_GT_MANIFEST;
  } else if (autoWarna === 'KUNING') {
    tingkatAnomali = 'PERLU_PEMERIKSAAN';
    indikasiPesan = PESAN_PERLU_PEMERIKSAAN;
  }

  const titiks = sortedCheckpoints.map((c) => {
    const cctvNum = c.jumlahCctv ?? 0;
    const diff = c.jumlahCctv !== null && manifest !== null ? c.jumlahCctv - manifest : 0;
    return {
      urutan: c.urutan,
      kodeTitik: c.kodeTitik,
      namaTitik: c.namaTitik,
      isTransit: false,
      jumlahLoket: manifest ?? 0,
      jumlahManifest: manifest ?? 0,
      jumlahCctv: cctvNum,
      selisihCctvManifest: diff,
      selisihManifestLoket: 0,
      selisihCctvLoket: diff,
    };
  });

  return {
    arahRute,
    manifestVal: manifest,
    cctvVal: maxCctv,
    selisihTanya,
    jumlahNumpangTransit: transitCount,
    jumlahAkhirPku: jumlahAkhir,
    jumlahAkhirDumai: null,
    warnaStatus,
    tingkatAnomali,
    indikasiPesan,
    totalLoket: manifest ?? 0,
    totalManifest: manifest ?? 0,
    totalCctv: maxCctv ?? (status === 'PERJALANAN_OFF' ? 0 : jumlahAkhir ?? 0),
    selisihCctvManifest: effectiveDiff ?? 0,
    selisihManifestLoket: 0,
    selisihCctvLoket: effectiveDiff ?? 0,
    titiks,
  };
}
