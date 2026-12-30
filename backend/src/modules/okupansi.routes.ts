import { Router, Response } from 'express';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { aggregateOccupancy } from '../utils/passengerCalc';
import { generateShareToken } from '../utils/codeGenerator';
import { logActivity } from '../utils/audit';
import {
  createTamPdf,
  drawBorderedTable,
  drawInfoBox,
  drawKpiStrip,
  drawSectionTitle,
  drawTamLetterhead,
  finalizeTamPdf,
  PdfCellInput,
} from '../utils/pdfReport';

const router = Router();
router.use(requireAuth);

export const NAMA_BULAN = [
  'Semua Bulan',
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export interface OkupansiShareRecord {
  token: string;
  judul: string;
  jenisTrayek: 'AKDP' | 'AKAP';
  bulan: number;
  tahun: number;
  onlyFinal: boolean;
  catatanPimpinan: string | null;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  accessCount: number;
  lastAccessedAt: string | null;
}

export async function queryOccupancy(query: Record<string, unknown>) {
  const jenisTrayek = (query.jenisTrayek as 'AKDP' | 'AKAP' | undefined) || 'AKDP';
  const bulan = query.bulan ? Number(query.bulan) : 0;
  const tahun = query.tahun ? Number(query.tahun) : new Date().getFullYear();
  const trayekId = query.trayekId ? Number(query.trayekId) : undefined;
  const armadaId = query.armadaId ? Number(query.armadaId) : undefined;
  const katalogKelasId = query.katalogKelasId ? Number(query.katalogKelasId) : undefined;
  const onlyFinal = query.onlyFinal === 'true' || query.onlyFinal === true;

  let dateFilter: Prisma.DateTimeFilter;
  if (bulan >= 1 && bulan <= 12) {
    dateFilter = {
      gte: new Date(Date.UTC(tahun, bulan - 1, 1)),
      lt: new Date(Date.UTC(tahun, bulan, 1)),
    };
  } else {
    dateFilter = {
      gte: new Date(Date.UTC(tahun, 0, 1)),
      lt: new Date(Date.UTC(tahun + 1, 0, 1)),
    };
  }

  const reports = await prisma.reportPenumpang.findMany({
    where: {
      deletedAt: null,
      jenisTrayek,
      tanggalPerjalanan: dateFilter,
      ...(trayekId ? { trayekId } : {}),
      ...(armadaId ? { armadaId } : {}),
      ...(jenisTrayek === 'AKAP' && katalogKelasId ? { katalogKelasId } : {}),
      ...(onlyFinal ? { isFinal: true } : {}),
    },
    include: {
      armada: { select: { id: true, platNomor: true, namaArmada: true, kapasitasKursi: true } },
      trayek: { select: { id: true, kodeTrayek: true, namaTrayek: true } },
      katalogKelas: { select: { kodeSeri: true } },
      titiks: { orderBy: { urutan: 'asc' } },
    },
    orderBy: { tanggalPerjalanan: 'asc' },
  });

  const defaultSeats = jenisTrayek === 'AKAP' ? 30 : 32;
  const result = aggregateOccupancy(
    reports.map((r) => ({
      id: r.id,
      tanggalPerjalanan: r.tanggalPerjalanan,
      armadaId: r.armadaId ?? 0,
      platNomor: r.armada?.platNomor || r.backupArmadaLabel?.split(' - ')[0]?.trim() || 'BACKUP',
      namaArmada: r.armada?.namaArmada || r.backupArmadaLabel || 'Armada Backup (Pariwisata)',
      ruteLabel: r.trayek.kodeTrayek,
      seriKode: r.jenisTrayek === 'AKAP' ? r.katalogKelas?.kodeSeri ?? null : null,
      kapasitasKursi: r.armada?.kapasitasKursi ?? defaultSeats,
      totalLoket: r.totalLoket,
      totalManifest: r.totalManifest,
      totalCctv: r.totalCctv,
      selisihCctvManifest: r.selisihCctvManifest,
      tingkatAnomali: r.tingkatAnomali,
      statusReport: r.statusReport,
      titiks: r.titiks.map((t) => ({
        namaTitik: t.namaTitik,
        isTransit: t.isTransit,
        jumlahLoket: t.jumlahLoket,
        jumlahManifest: t.jumlahManifest,
        jumlahCctv: t.jumlahCctv,
      })),
    }))
  );

  return {
    filter: {
      jenisTrayek,
      bulan,
      namaBulan: NAMA_BULAN[bulan] || 'Semua Bulan',
      tahun,
      onlyFinal,
    },
    ...result,
  };
}

export type OccupancyData = Awaited<ReturnType<typeof queryOccupancy>>;

export async function renderExecutiveOccupancyPdf(
  res: Response,
  data: OccupancyData,
  extra?: { judul?: string; catatanPimpinan?: string | null }
): Promise<void> {
  const periodeLabel = `${data.filter.namaBulan.toUpperCase()} ${data.filter.tahun}`;
  const baseName = `laporan-okupansi-${data.filter.jenisTrayek.toLowerCase()}-${data.filter.tahun}-${data.filter.bulan || 'all'}.pdf`;
  const ctx = await createTamPdf(res, { filename: baseName, layout: 'portrait', margin: 34 });
  const rk = data.ringkasan;

  let y = drawTamLetterhead(ctx, {
    title: extra?.judul || `LAPORAN EKSEKUTIF OKUPANSI PENUMPANG (${data.filter.jenisTrayek})`,
    subtitle: `PERIODE: ${periodeLabel}${data.filter.onlyFinal ? ' — HANYA DATA FINAL' : ''}`,
    startY: 28,
  });

  // Dynamic-height Executive Summary box (never clips long notes)
  const topUnit = data.topArmadaSelisih[0];
  const summaryLines = [
    `- Kepatuhan Operasional: ${rk.totalTripSesuai} dari ${rk.totalTrip} trip aktif (${rk.tingkatKepatuhanPersen}%) sesuai prosedur monitoring.`,
    `- Keterisian Armada: Total ${rk.totalCctv} penumpang CCTV (rata-rata ${rk.rataRataPenumpangPerTrip} pnp/trip, okupansi kursi ${rk.okupansiPersen}%).`,
    `- Selisih CCTV vs Manifest: ${rk.totalSelisihManifestCctv > 0 ? `+${rk.totalSelisihManifestCctv}` : rk.totalSelisihManifestCctv} pnp${
      topUnit ? ` - unit prioritas evaluasi: ${topUnit.platNomor} (+${topUnit.selisih} pnp).` : ' (aman, tidak ada lonjakan tanpa tercatat).'
    }`,
  ];
  if (extra?.catatanPimpinan) {
    summaryLines.push(`- Catatan Tim Monitoring: ${extra.catatanPimpinan}`);
  }

  y = drawInfoBox(ctx, {
    y,
    title: 'RINGKASAN EKSEKUTIF UNTUK PIMPINAN',
    lines: summaryLines,
    bgColor: '#FAF2E0',
    accentColor: '#D4A44C',
    borderColor: '#E0C484',
    fontSize: 7.5,
  });

  // 4 KPI Cards Strip
  y = drawKpiStrip(ctx, y, [
    { label: 'TOTAL TRIP AKTIF', val: String(rk.totalTrip), sub: `Termasuk off: ${rk.totalTripTermasukOff}`, accentHex: '#3A2316' },
    { label: 'PENUMPANG CCTV', val: String(rk.totalCctv), sub: `Manifest: ${rk.totalManifest} | Loket: ${rk.totalLoket}`, accentHex: '#3A2316' },
    { label: 'OKUPANSI KURSI', val: `${rk.okupansiPersen}%`, sub: `Rata2 ${rk.rataRataPenumpangPerTrip} pnp/trip`, accentHex: '#D4A44C' },
    { label: 'KEPATUHAN TRIP', val: `${rk.tingkatKepatuhanPersen}%`, sub: `${rk.totalTripSesuai} sesuai | ${rk.totalTripAnomali} anomali`, accentHex: '#059669' },
  ]);

  // Table 1: Rekap per Kota/Titik
  y = drawSectionTitle(ctx, '1. REKAP JUMLAH AKHIR PENUMPANG PER KOTA / TITIK', y);
  const sumKotaMan = data.rekapPerKota.reduce((s, k) => s + k.totalManifest, 0);
  const sumKotaCctv = data.rekapPerKota.reduce((s, k) => s + k.totalCctv, 0);
  const sumKotaSel = sumKotaCctv - sumKotaMan;
  y = drawBorderedTable(ctx, {
    y,
    columns: [
      { label: 'No', w: 28, align: 'center' },
      { label: 'Kota / Titik', w: 220, align: 'left' },
      { label: 'Total Manifest', w: 92, align: 'center' },
      { label: 'Total CCTV', w: 92, align: 'center' },
      { label: 'Selisih (CCTV - Man)', w: 95, align: 'center' },
    ],
    rows: data.rekapPerKota.map((k, idx): PdfCellInput[] => [
      String(idx + 1),
      { text: k.kota, bold: true },
      String(k.totalManifest),
      String(k.totalCctv),
      {
        text: k.selisih > 0 ? `+${k.selisih}` : String(k.selisih),
        bold: true,
        fillColor: k.selisih > 0 ? '#FEE2E2' : k.selisih < 0 ? '#FEF3C7' : '#DCFCE7',
        textColor: k.selisih > 0 ? '#991B1B' : k.selisih < 0 ? '#92400E' : '#166534',
      },
    ]),
    footerRow: [
      '',
      'TOTAL',
      String(sumKotaMan),
      String(sumKotaCctv),
      sumKotaSel > 0 ? `+${sumKotaSel}` : String(sumKotaSel),
    ],
    rowH: 16,
    headerH: 19,
  });
  y += 14;

  // Table 2: Rekap per Plat Nomor
  y = drawSectionTitle(ctx, '2. REKAP PERFORMA & OKUPANSI KURSI PER PLAT NOMOR', y);
  y = drawBorderedTable(ctx, {
    y,
    columns: [
      { label: 'No', w: 24, align: 'center' },
      { label: 'Plat Nomor', w: 72, align: 'left' },
      { label: 'Nama Armada', w: 126, align: 'left' },
      { label: 'Trip', w: 36, align: 'center' },
      { label: 'Manifest', w: 54, align: 'center' },
      { label: 'CCTV', w: 54, align: 'center' },
      { label: 'Selisih', w: 48, align: 'center' },
      { label: 'Rata2/Trip', w: 56, align: 'center' },
      { label: '% Kursi', w: 57, align: 'center' },
    ],
    rows: data.rekapPerPlat.map((p, idx): PdfCellInput[] => [
      String(idx + 1),
      { text: p.platNomor, bold: true },
      p.namaArmada,
      String(p.jumlahTrip),
      String(p.totalManifest),
      String(p.totalCctv),
      {
        text: p.selisih > 0 ? `+${p.selisih}` : String(p.selisih),
        bold: true,
        fillColor: p.selisih > 0 ? '#FEE2E2' : p.selisih < 0 ? '#FEF3C7' : '#DCFCE7',
        textColor: p.selisih > 0 ? '#991B1B' : p.selisih < 0 ? '#92400E' : '#166534',
      },
      String(p.rataRataPnp),
      {
        text: `${p.okupansiPersen}%`,
        bold: true,
        textColor: p.okupansiPersen >= 70 ? '#166534' : p.okupansiPersen >= 40 ? '#7A522E' : '#92400E',
      },
    ]),
    footerRow: [
      '',
      'TOTAL',
      `${data.rekapPerPlat.length} unit armada`,
      String(rk.totalTrip),
      String(rk.totalManifest),
      String(rk.totalCctv),
      rk.totalSelisihManifestCctv > 0 ? `+${rk.totalSelisihManifestCctv}` : String(rk.totalSelisihManifestCctv),
      String(rk.rataRataPenumpangPerTrip),
      `${rk.okupansiPersen}%`,
    ],
    rowH: 16,
    headerH: 19,
  });
  y += 14;

  // Table 3: Ringkasan Anomali
  const a = data.ringkasanAnomali;
  y = drawSectionTitle(ctx, '3. RINGKASAN ANOMALI & KETERANGAN OPERASIONAL', y);
  y = drawBorderedTable(ctx, {
    y,
    columns: [
      { label: 'Kategori Anomali', w: 380, align: 'left' },
      { label: 'Jumlah Kejadian', w: 147, align: 'center' },
    ],
    rows: [
      ['Manifest Belum Fix', { text: String(a.manifestBelumFix), bold: true, textColor: a.manifestBelumFix > 0 ? '#92400E' : '#166534' }],
      ['Tidak Ada Surat Jalan', { text: String(a.tidakAdaSuratJalan), bold: true, textColor: a.tidakAdaSuratJalan > 0 ? '#991B1B' : '#166534' }],
      ['Tidak Ada Keterangan', { text: String(a.tidakAdaKeterangan), bold: true, textColor: a.tidakAdaKeterangan > 0 ? '#991B1B' : '#166534' }],
      ['Perjalanan Off (Mati) — dikecualikan dari rata-rata okupansi', String(a.perjalananOff)],
      ['Tidak Ada CCTV', { text: String(a.tidakAdaCctv), bold: true, textColor: a.tidakAdaCctv > 0 ? '#92400E' : '#166534' }],
      ['Selisih Penumpang (CCTV != Manifest)', { text: String(a.selisihPenumpang), bold: true, textColor: a.selisihPenumpang > 0 ? '#991B1B' : '#166534' }],
      ['Trip Belum Selesai Diperiksa', { text: String(a.tripBelumSelesai), bold: true, textColor: a.tripBelumSelesai > 0 ? '#92400E' : '#166534' }],
    ],
    rowH: 15.5,
    headerH: 18,
  });
  y += 12;

  // Panduan Cara Kerja Laporan
  drawInfoBox(ctx, {
    y,
    title: 'CARA KERJA LAPORAN INI (PANDUAN SINGKAT)',
    lines: [
      '1. Data ditarik 100% otomatis dari Report Penumpang harian (tanpa input ulang) dan tidak menghitung ganda titik transit.',
      '2. Selisih positif (+) berarti penumpang CCTV lebih banyak dari Manifest (indikasi penumpang naik di luar loket).',
      '3. Trip berstatus Off / Mati tetap dicatat dalam anomali namun tidak dimasukkan ke rata-rata okupansi.',
    ],
    bgColor: '#F7F5F0',
    borderColor: '#E6DDD2',
    fontSize: 6.9,
  });

  await finalizeTamPdf(ctx);
}

router.get(
  '/',
  requirePermission('okupansi.view'),
  asyncHandler(async (req, res) => {
    const data = await queryOccupancy(req.query as Record<string, unknown>);
    res.json(data);
  })
);

router.get(
  '/export',
  requirePermission('okupansi.export'),
  asyncHandler(async (req, res) => {
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const data = await queryOccupancy(req.query as Record<string, unknown>);
    const periodeLabel = `${data.filter.namaBulan.toUpperCase()} ${data.filter.tahun}`;
    const baseName = `laporan-okupansi-${data.filter.jenisTrayek.toLowerCase()}-${data.filter.tahun}-${data.filter.bulan || 'all'}`;

    if (format === 'csv') {
      const headers = ['Plat Nomor', 'Nama Armada', 'Rute', 'Jumlah Trip', 'Total Loket', 'Total Manifest', 'Total CCTV', 'Selisih', 'Rata2/Trip', '% Kursi'];
      const lines = [
        `"PT. TUNAS ANTARNUSA MUDA - LAPORAN OKUPANSI PENUMPANG ${data.filter.jenisTrayek}"`,
        `"PERIODE: ${periodeLabel}"`,
        '',
        headers.join(','),
        ...data.rekapPerPlat.map((p) =>
          [p.platNomor, `"${p.namaArmada}"`, p.rute, p.jumlahTrip, p.totalLoket, p.totalManifest, p.totalCctv, p.selisih, p.rataRataPnp, `${p.okupansiPersen}%`].join(',')
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.csv"`);
      res.send(lines.join('\n'));
      return;
    }

    if (format === 'pdf') {
      await renderExecutiveOccupancyPdf(res, data);
      return;
    }

    // XLSX multi-sheet with merged PO TAM titles, widths & totals
    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.aoa_to_sheet([
      ['PT. TUNAS ANTARNUSA MUDA (PO TAM)'],
      [`LAPORAN EKSEKUTIF OKUPANSI PENUMPANG (${data.filter.jenisTrayek})`],
      [`PERIODE: ${periodeLabel}${data.filter.onlyFinal ? ' — HANYA DATA FINAL' : ''}`],
      [],
      ['Indikator Kinerja', 'Nilai'],
      ['Total Trip Aktif', data.ringkasan.totalTrip],
      ['Total Trip (Termasuk Off)', data.ringkasan.totalTripTermasukOff],
      ['Total Penumpang Loket', data.ringkasan.totalLoket],
      ['Total Penumpang Manifest', data.ringkasan.totalManifest],
      ['Total Penumpang CCTV', data.ringkasan.totalCctv],
      ['Selisih CCTV - Manifest', data.ringkasan.totalSelisihManifestCctv],
      ['Rata-rata Penumpang / Trip', data.ringkasan.rataRataPenumpangPerTrip],
      ['Okupansi Kursi (%)', `${data.ringkasan.okupansiPersen}%`],
      ['Tingkat Kepatuhan Trip (%)', `${data.ringkasan.tingkatKepatuhanPersen}%`],
      ['Trip Sesuai', data.ringkasan.totalTripSesuai],
      ['Trip Anomali', data.ringkasan.totalTripAnomali],
      ['Trip Belum Diperiksa', data.ringkasan.totalTripBelumDiperiksa],
    ]);
    wsSummary['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 1 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 1 } },
    ];
    wsSummary['!cols'] = [{ wch: 32 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

    const kotaAoa = [
      ['PT. TUNAS ANTARNUSA MUDA (PO TAM) — REKAP PENUMPANG PER KOTA / TITIK'],
      [`${data.filter.jenisTrayek} · PERIODE: ${periodeLabel}`],
      [],
      ['No', 'Kota / Titik', 'Total Loket', 'Total Manifest', 'Total CCTV', 'Selisih'],
      ...data.rekapPerKota.map((k, idx) => [idx + 1, k.kota, k.totalLoket, k.totalManifest, k.totalCctv, k.selisih]),
    ];
    const wsKota = XLSX.utils.aoa_to_sheet(kotaAoa);
    wsKota['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
    ];
    wsKota['!cols'] = [{ wch: 5 }, { wch: 24 }, { wch: 14 }, { wch: 15 }, { wch: 13 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, wsKota, 'Rekap Per Kota');

    const isAkap = data.filter.jenisTrayek === 'AKAP';
    const platHeaders = [
      'No', 'Plat Nomor', 'Nama Armada', ...(isAkap ? ['Seri'] : []), 'Rute',
      'Jumlah Trip', 'Total Loket', 'Total Manifest', 'Total CCTV', 'Selisih', 'Rata2 / Trip', 'Okupansi Kursi (%)',
    ];
    const platAoa = [
      [`PT. TUNAS ANTARNUSA MUDA (PO TAM) — REKAP PERFORMA PER ARMADA (${data.filter.jenisTrayek})`],
      [`PERIODE: ${periodeLabel}`],
      [],
      platHeaders,
      ...data.rekapPerPlat.map((p, idx) => [
        idx + 1, p.platNomor, p.namaArmada, ...(isAkap ? [p.seriKode || '-'] : []), p.rute,
        p.jumlahTrip, p.totalLoket, p.totalManifest, p.totalCctv, p.selisih, p.rataRataPnp, `${p.okupansiPersen}%`,
      ]),
      [
        '', 'TOTAL', `${data.rekapPerPlat.length} unit`, ...(isAkap ? [''] : []), '',
        data.ringkasan.totalTrip, data.ringkasan.totalLoket, data.ringkasan.totalManifest, data.ringkasan.totalCctv,
        data.ringkasan.totalSelisihManifestCctv, data.ringkasan.rataRataPenumpangPerTrip, `${data.ringkasan.okupansiPersen}%`,
      ],
    ];
    const wsPlat = XLSX.utils.aoa_to_sheet(platAoa);
    wsPlat['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: platHeaders.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: platHeaders.length - 1 } },
    ];
    wsPlat['!cols'] = [
      { wch: 5 }, { wch: 14 }, { wch: 24 }, ...(isAkap ? [{ wch: 10 }] : []), { wch: 18 },
      { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 10 }, { wch: 13 }, { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(wb, wsPlat, 'Rekap Per Plat');

    const a = data.ringkasanAnomali;
    const wsAnomali = XLSX.utils.aoa_to_sheet([
      [`PT. TUNAS ANTARNUSA MUDA (PO TAM) — RINGKASAN ANOMALI (${data.filter.jenisTrayek})`],
      [`PERIODE: ${periodeLabel}`],
      [],
      ['Kategori', 'Jumlah Kejadian'],
      ['Manifest Belum Fix', a.manifestBelumFix],
      ['Tidak Ada Surat Jalan', a.tidakAdaSuratJalan],
      ['Tidak Ada Keterangan', a.tidakAdaKeterangan],
      ['Perjalanan Off (Mati)', a.perjalananOff],
      ['Tidak Ada CCTV', a.tidakAdaCctv],
      ['Selisih Penumpang', a.selisihPenumpang],
      ['Trip Belum Selesai', a.tripBelumSelesai],
    ]);
    wsAnomali['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 1 } },
    ];
    wsAnomali['!cols'] = [{ wch: 30 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsAnomali, 'Ringkasan Anomali');

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.xlsx"`);
    res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  })
);

// =========================================================
// PUBLIC SHARE LINK MANAGEMENT UNTUK ATASAN / MANAJEMEN
// (Disimpan di system_settings kategori 'okupansi_share')
// =========================================================

const createShareSchema = z.object({
  jenisTrayek: z.enum(['AKDP', 'AKAP']),
  bulan: z.coerce.number().int().min(0).max(12),
  tahun: z.coerce.number().int().min(2020).max(2100),
  onlyFinal: z.boolean().optional().default(false),
  judul: z.string().max(150).optional().nullable(),
  catatanPimpinan: z.string().max(600).optional().nullable(),
  expiresInDays: z.coerce.number().int().min(0).max(365).optional().default(30),
});

router.get(
  '/shares',
  requirePermission('okupansi.view'),
  asyncHandler(async (_req, res) => {
    const rows = await prisma.systemSetting.findMany({
      where: { category: 'okupansi_share' },
      orderBy: { updatedAt: 'desc' },
    });
    const data = rows
      .map((r) => r.value as unknown as OkupansiShareRecord)
      .filter((v) => v && v.token)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ data });
  })
);

router.post(
  '/shares',
  requirePermission('okupansi.export'),
  validateBody(createShareSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof createShareSchema>;
    const token = generateShareToken(24);
    const periodeLabel = `${NAMA_BULAN[payload.bulan] || 'Semua Bulan'} ${payload.tahun}`;
    const expiresAt =
      payload.expiresInDays > 0
        ? new Date(Date.now() + payload.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
        : null;

    const record: OkupansiShareRecord = {
      token,
      judul: payload.judul?.trim() || `Laporan Okupansi ${payload.jenisTrayek} — ${periodeLabel}`,
      jenisTrayek: payload.jenisTrayek,
      bulan: payload.bulan,
      tahun: payload.tahun,
      onlyFinal: payload.onlyFinal,
      catatanPimpinan: payload.catatanPimpinan?.trim() || null,
      isActive: true,
      createdBy: req.user!.fullName,
      createdAt: new Date().toISOString(),
      expiresAt,
      accessCount: 0,
      lastAccessedAt: null,
    };

    await prisma.systemSetting.create({
      data: {
        key: `okupansi_share_${token}`,
        category: 'okupansi_share',
        description: `Link publik laporan okupansi: ${record.judul}`,
        value: record as unknown as Prisma.InputJsonValue,
        updatedBy: req.user!.fullName,
      },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_OKUPANSI_SHARE',
        module: 'okupansi',
        entityType: 'OkupansiShare',
        entityId: token,
        description: `Membuat link laporan eksekutif untuk atasan: ${record.judul}.`,
      },
      req
    );

    res.status(201).json({ data: record });
  })
);

router.patch(
  '/shares/:token',
  requirePermission('okupansi.export'),
  asyncHandler(async (req, res) => {
    const token = String(req.params.token);
    const key = `okupansi_share_${token}`;
    const row = await prisma.systemSetting.findUnique({ where: { key } });
    if (!row || row.category !== 'okupansi_share') {
      throw new AppError('Link laporan tidak ditemukan.', 404);
    }
    const existing = row.value as unknown as OkupansiShareRecord;
    const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : !existing.isActive;
    const updated: OkupansiShareRecord = { ...existing, isActive };

    await prisma.systemSetting.update({
      where: { key },
      data: {
        value: updated as unknown as Prisma.InputJsonValue,
        updatedBy: req.user!.fullName,
      },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: isActive ? 'REACTIVATE_OKUPANSI_SHARE' : 'REVOKE_OKUPANSI_SHARE',
        module: 'okupansi',
        entityType: 'OkupansiShare',
        entityId: token,
        description: `${isActive ? 'Mengaktifkan kembali' : 'Mencabut'} link laporan: ${updated.judul}.`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.delete(
  '/shares/:token',
  requirePermission('okupansi.export'),
  asyncHandler(async (req, res) => {
    const token = String(req.params.token);
    const key = `okupansi_share_${token}`;
    await prisma.systemSetting.deleteMany({ where: { key, category: 'okupansi_share' } });
    res.json({ message: 'Link laporan berhasil dihapus.' });
  })
);

export default router;
