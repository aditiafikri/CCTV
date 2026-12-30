import { ReportPenumpangTitik, TingkatAnomali } from '@/types';

export function calculateReportClient(titiks: ReportPenumpangTitik[], statusReport?: string) {
  const rows = titiks.map((t) => {
    const loket = Math.max(0, Number(t.jumlahLoket) || 0);
    const manifest = Math.max(0, Number(t.jumlahManifest) || 0);
    const cctv = Math.max(0, Number(t.jumlahCctv) || 0);
    return {
      ...t,
      jumlahLoket: loket,
      jumlahManifest: manifest,
      jumlahCctv: cctv,
      selisihCctvManifest: cctv - manifest,
      selisihManifestLoket: manifest - loket,
      selisihCctvLoket: cctv - loket,
    };
  });

  const nonTransit = rows.filter((r) => !r.isTransit);
  const src = nonTransit.length > 0 ? nonTransit : rows;

  const totalLoket = src.reduce((s, r) => s + r.jumlahLoket, 0);
  const totalManifest = src.reduce((s, r) => s + r.jumlahManifest, 0);
  const totalCctv = src.reduce((s, r) => s + r.jumlahCctv, 0);
  const selisihCctvManifest = totalCctv - totalManifest;
  const selisihManifestLoket = totalManifest - totalLoket;
  const selisihCctvLoket = totalCctv - totalLoket;

  const anyGt = src.some((r) => r.selisihCctvManifest > 0);
  const anyDiff = src.some(
    (r) => r.selisihCctvManifest !== 0 || r.selisihManifestLoket !== 0 || r.selisihCctvLoket !== 0
  );

  let tingkatAnomali: TingkatAnomali = 'NORMAL';
  let indikasiPesan: string | null = null;

  if (statusReport === 'ADA_PELANGGARAN' || selisihCctvManifest > 0 || anyGt) {
    tingkatAnomali = 'INDIKASI_PELANGGARAN';
    indikasiPesan = 'INDIKASI PENUMPANG TIDAK TERCATAT DALAM MANIFEST.';
  } else if (
    anyDiff ||
    selisihCctvManifest !== 0 ||
    selisihManifestLoket !== 0 ||
    ['TIDAK_ADA_SJ', 'TIDAK_ADA_CCTV', 'MANIFEST_BELUM_FIX', 'TIDAK_ADA_KETERANGAN', 'PERLU_INVESTIGASI'].includes(
      statusReport || ''
    )
  ) {
    tingkatAnomali = 'PERLU_PEMERIKSAAN';
    indikasiPesan = 'Ditemukan perbedaan data loket, manifest, atau CCTV. Harap verifikasi operator.';
  }

  return {
    rows,
    totalLoket,
    totalManifest,
    totalCctv,
    selisihCctvManifest,
    selisihManifestLoket,
    selisihCctvLoket,
    tingkatAnomali,
    indikasiPesan,
  };
}
