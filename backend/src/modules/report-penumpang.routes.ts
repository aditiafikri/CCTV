import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import path from 'path';
import { z } from 'zod';
import { Prisma, StatusReportPenumpang } from '@prisma/client';
import { prisma, runTx } from '../config/prisma';
import { storage, sanitizeFileName, validateMagicBytes } from '../config/storage';
import { getCfEnv, isCloudflareWorkers } from '../config/cfContext';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { buildPaginatedResponse, parsePagination, parseDateOnly, formatDateOnly } from '../utils/pagination';
import { calculateReportPenumpang, computeDailyGridRow, computeAkapGridRow, summarizeDailySheet } from '../utils/passengerCalc';
import { generateDocCode } from '../utils/codeGenerator';
import { ensureDefaultTrayek } from '../utils/defaultTrayek';
import { logActivity } from '../utils/audit';
import { createNotification } from '../utils/notification';
import {
  createTamPdf,
  drawBorderedTable,
  drawTamLetterhead,
  finalizeTamPdf,
  PdfCellInput,
} from '../utils/pdfReport';

const router = Router();
router.use(requireAuth);

const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const titikInputSchema = z.object({
  urutan: z.coerce.number().int().min(1),
  namaTitik: z.string().min(1).max(100),
  kodeTitik: z.string().max(20).optional().nullable(),
  isTransit: z.boolean().default(false),
  jumlahLoket: z.coerce.number().int().min(0).default(0),
  jumlahManifest: z.coerce.number().int().min(0).default(0),
  jumlahCctv: z.coerce.number().int().min(0).default(0),
  keterangan: z.string().max(255).optional().nullable(),
});

const reportSchema = z.object({
  tanggalPerjalanan: z.string().min(8, 'Tanggal perjalanan wajib diisi'),
  jamKeberangkatan: z.string().min(4, 'Jam keberangkatan wajib diisi').max(10),
  armadaId: z.coerce.number().int().positive('Armada wajib dipilih'),
  namaSopir: z.string().min(2, 'Nama sopir wajib diisi').max(120),
  namaCrew: z.string().max(120).optional().nullable(),
  picMonitoringNama: z.string().min(2).max(120).optional(),
  statusReport: z
    .enum([
      'BELUM_DIPERIKSA',
      'SEDANG_DIPERIKSA',
      'OKE',
      'NUMPANG_TRANSIT',
      'TIDAK_ADA_SJ',
      'TIDAK_ADA_CCTV',
      'MANIFEST_BELUM_FIX',
      'TIDAK_ADA_KETERANGAN',
      'PERLU_INVESTIGASI',
      'ADA_PELANGGARAN',
      'PERJALANAN_OFF',
      'SELESAI',
    ])
    .default('BELUM_DIPERIKSA'),
  isFinal: z.boolean().optional().default(false),
  catatan: z.string().optional().nullable(),
  hasilPemeriksaan: z.string().optional().nullable(),
  titiks: z.array(titikInputSchema).min(1, 'Minimal harus terdapat 1 titik pemeriksaan'),
});

const escalateSchema = z.object({
  jenisPelanggaran: z.string().min(2, 'Jenis pelanggaran wajib dipilih').max(120),
  lokasiKejadian: z.string().max(150).optional().nullable(),
  jumlahPenumpangTerkait: z.coerce.number().int().min(0).optional(),
  findingReport: z.string().min(5, 'Finding report wajib diisi'),
  actionPlan: z.string().min(5, 'Action plan wajib diisi'),
});

function buildWhere(query: Record<string, unknown>): Prisma.ReportPenumpangWhereInput {
  const jenisTrayek = query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
  const statusReport = query.statusReport as StatusReportPenumpang | undefined;
  const tingkatAnomali = query.tingkatAnomali as 'NORMAL' | 'PERLU_PEMERIKSAAN' | 'INDIKASI_PELANGGARAN' | undefined;
  const trayekId = query.trayekId ? Number(query.trayekId) : undefined;
  const armadaId = query.armadaId ? Number(query.armadaId) : undefined;
  const bulan = query.bulan ? Number(query.bulan) : undefined;
  const tahun = query.tahun ? Number(query.tahun) : undefined;
  const tanggal = query.tanggal as string | undefined;
  const sopir = (query.sopir as string | undefined)?.trim();
  const search = (query.search as string | undefined)?.trim();

  let dateFilter: Prisma.DateTimeFilter | undefined;
  if (tanggal) {
    const d = parseDateOnly(tanggal);
    if (d) dateFilter = { equals: d };
  } else if (tahun && bulan) {
    const start = new Date(Date.UTC(tahun, bulan - 1, 1));
    const end = new Date(Date.UTC(tahun, bulan, 1));
    dateFilter = { gte: start, lt: end };
  } else if (tahun) {
    dateFilter = { gte: new Date(Date.UTC(tahun, 0, 1)), lt: new Date(Date.UTC(tahun + 1, 0, 1)) };
  }

  return {
    deletedAt: null,
    ...(jenisTrayek ? { jenisTrayek } : {}),
    ...(statusReport ? { statusReport } : {}),
    ...(tingkatAnomali ? { tingkatAnomali } : {}),
    ...(trayekId ? { trayekId } : {}),
    ...(armadaId ? { armadaId } : {}),
    ...(dateFilter ? { tanggalPerjalanan: dateFilter } : {}),
    ...(sopir ? { namaSopir: { contains: sopir } } : {}),
    ...(search
      ? {
          OR: [
            { nomorReport: { contains: search } },
            { namaSopir: { contains: search } },
            { namaCrew: { contains: search } },
            { armada: { platNomor: { contains: search } } },
            { armada: { namaArmada: { contains: search } } },
            { backupArmadaLabel: { contains: search } },
            { trayek: { kodeTrayek: { contains: search } } },
          ],
        }
      : {}),
  };
}

router.get(
  '/',
  requirePermission('report.view'),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, 15, 200);
    const where = buildWhere(req.query as Record<string, unknown>);

    const [rows, total] = await Promise.all([
      prisma.reportPenumpang.findMany({
        where,
        include: {
          armada: { select: { id: true, platNomor: true, namaArmada: true, jenisTrayek: true, kapasitasKursi: true } },
          trayek: { select: { id: true, kodeTrayek: true, namaTrayek: true } },
          katalogKelas: { select: { id: true, kodeSeri: true, namaSeri: true, kategoriKelas: true, warnaBadge: true } },
          titiks: { orderBy: { urutan: 'asc' } },
          pelanggaran: { select: { id: true, nomorLaporan: true, status: true } },
          _count: { select: { buktiLinks: true, details: true } },
        },
        orderBy: [{ tanggalPerjalanan: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.reportPenumpang.count({ where }),
    ]);

    res.json(buildPaginatedResponse(rows, total, page, limit));
  })
);

const STATUS_LABEL_MAP: Record<string, string> = {
  BELUM_DIPERIKSA: 'Belum Diperiksa',
  SEDANG_DIPERIKSA: 'Sedang Diperiksa',
  OKE: 'Oke',
  NUMPANG_TRANSIT: 'Numpang & Transit',
  TIDAK_ADA_SJ: 'Tidak Ada SJ',
  TIDAK_ADA_CCTV: 'Tidak Ada CCTV',
  MANIFEST_BELUM_FIX: 'Manifest Belum Fix',
  TIDAK_ADA_KETERANGAN: 'Tanpa Keterangan',
  PERLU_INVESTIGASI: 'Perlu Investigasi',
  ADA_PELANGGARAN: 'Ada Pelanggaran',
  PERJALANAN_OFF: 'Off',
  SELESAI: 'Selesai',
};

function formatStatusLabel(status: string): string {
  return STATUS_LABEL_MAP[status] || status;
}

router.get(
  '/export',
  requirePermission('report.view'),
  asyncHandler(async (req, res) => {
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const where = buildWhere(req.query as Record<string, unknown>);
    const rows = await prisma.reportPenumpang.findMany({
      where,
      include: { armada: true, trayek: true, katalogKelas: true, titiks: { orderBy: { urutan: 'asc' } } },
      orderBy: [{ tanggalPerjalanan: 'asc' }, { slotUrutan: 'asc' }, { jamKeberangkatan: 'asc' }, { id: 'asc' }],
    });

    const jenisLabel = (req.query.jenisTrayek as string) || 'AKDP & AKAP';
    const isAkap = jenisLabel === 'AKAP';
    const tanggalStr = req.query.tanggal ? String(req.query.tanggal) : '';
    const periodeLabel = tanggalStr
      ? `TANGGAL: ${tanggalStr}`
      : req.query.bulan && Number(req.query.bulan) > 0
      ? `PERIODE: BULAN ${req.query.bulan} / ${req.query.tahun || ''}`
      : req.query.tahun
      ? `TAHUN: ${req.query.tahun}`
      : 'SEMUA PERIODE';

    if (format === 'pdf') {
      const fileSlug = `${jenisLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${tanggalStr ? `-${tanggalStr}` : ''}`;
      const ctx = await createTamPdf(res, { filename: `report-penumpang-${fileSlug}.pdf`, layout: 'landscape', margin: 26 });
      const y = drawTamLetterhead(ctx, {
        title: `REPORT PENUMPANG ${jenisLabel}`,
        subtitle: periodeLabel,
        startY: 22,
      });

      let sumLoket = 0;
      let sumMan = 0;
      let sumCctv = 0;
      let sumPku = 0;
      let sumDmi = 0;
      let sumAkhirAkap = 0;

      const statusStyle = (status: string): { fillColor?: string; textColor?: string; bold?: boolean } => {
        if (status === 'OKE' || status === 'SELESAI') return { fillColor: '#DCFCE7', textColor: '#166534', bold: true };
        if (status === 'NUMPANG_TRANSIT') return { fillColor: '#DBEAFE', textColor: '#1E40AF', bold: true };
        if (status === 'TIDAK_ADA_SJ' || status === 'TIDAK_ADA_KETERANGAN' || status === 'ADA_PELANGGARAN') {
          return { fillColor: '#FEE2E2', textColor: '#991B1B', bold: true };
        }
        if (status === 'MANIFEST_BELUM_FIX' || status === 'PERLU_INVESTIGASI') {
          return { fillColor: '#FEF3C7', textColor: '#92400E', bold: true };
        }
        if (status === 'TIDAK_ADA_CCTV') return { fillColor: '#F5F0EB', textColor: '#44403C', bold: true };
        return {};
      };

      const diffStyle = (val: number | null): { fillColor?: string; textColor?: string; bold?: boolean } => {
        if (val === null) return {};
        if (val > 0) return { fillColor: '#FEE2E2', textColor: '#991B1B', bold: true };
        if (val < 0) return { fillColor: '#FEF3C7', textColor: '#92400E', bold: true };
        return { textColor: '#166534', bold: true };
      };

      if (isAkap) {
        const tableRows: PdfCellInput[][] = rows.map((r, idx) => {
          const isOff = r.statusReport === 'PERJALANAN_OFF';
          const isNoCctv = r.statusReport === 'TIDAK_ADA_CCTV';
          const man = r.manifestVal ?? r.totalManifest ?? 0;
          const akhir = r.jumlahAkhirPku ?? man;
          if (!isOff) {
            sumMan += man;
            sumAkhirAkap += akhir;
          }
          const unitLabel = r.armada
            ? `${r.armada.platNomor} - ${r.armada.namaArmada}`
            : `[BACKUP] ${r.backupArmadaLabel || 'Armada Backup'}`;
          const diffVal = isNoCctv ? null : (r.selisihTanya ?? r.selisihCctvManifest);
          const titiks = (r.titiks || []).slice().sort((a, b) => a.urutan - b.urutan);
          const tCells: PdfCellInput[] = Array.from({ length: 6 }, (_, i) => {
            if (isNoCctv) return '-';
            const t = titiks[i];
            if (!t) return '-';
            const val = t.jumlahCctv;
            const code = (t.kodeTitik || t.namaTitik).slice(0, 5);
            return {
              text: `${code}:${val}`,
              fillColor: val > man ? '#FEE2E2' : val < man ? '#FEF3C7' : undefined,
              textColor: val > man ? '#991B1B' : val < man ? '#92400E' : '#1C1917',
              bold: val !== man,
            };
          });
          return [
            String(idx + 1),
            formatDateOnly(r.tanggalPerjalanan),
            { text: r.katalogKelas?.kodeSeri || '-', bold: true },
            { text: unitLabel, bold: true },
            r.arahRute || r.trayek.kodeTrayek,
            r.namaSopir || '-',
            r.jamKeberangkatan,
            { text: String(man), bold: true },
            ...tCells,
            { text: diffVal === null ? '-' : String(diffVal), ...diffStyle(diffVal) },
            { text: formatStatusLabel(r.statusReport), ...statusStyle(r.statusReport) },
            { text: isOff ? '-' : String(akhir), bold: true },
          ];
        });

        drawBorderedTable(ctx, {
          y,
          columns: [
            { label: 'No', w: 20, align: 'center' },
            { label: 'Tgl', w: 48, align: 'center' },
            { label: 'Seri', w: 34, align: 'center' },
            { label: 'Plat & Armada', w: 112, align: 'left' },
            { label: 'Rute', w: 78, align: 'center' },
            { label: 'Crew', w: 56, align: 'left' },
            { label: 'Jam', w: 30, align: 'center' },
            { label: 'Man', w: 26, align: 'center' },
            { label: 'T1', w: 40, align: 'center' },
            { label: 'T2', w: 40, align: 'center' },
            { label: 'T3', w: 40, align: 'center' },
            { label: 'T4', w: 40, align: 'center' },
            { label: 'T5', w: 40, align: 'center' },
            { label: 'T6', w: 40, align: 'center' },
            { label: '?', w: 24, align: 'center' },
            { label: 'Keterangan', w: 78, align: 'center' },
            { label: 'Akhir', w: 34, align: 'center' },
          ],
          rows: tableRows,
          footerRow: [
            '', '', '', `TOTAL (${rows.length} trip)`, '', '', '', String(sumMan),
            '', '', '', '', '', '', '', '', String(sumAkhirAkap),
          ],
          rowH: 16,
          headerH: 19,
          fontSize: 6.2,
          headerFontSize: 6.4,
        });
      } else {
        const tableRows: PdfCellInput[][] = rows.map((r, idx) => {
          const isOff = r.statusReport === 'PERJALANAN_OFF';
          const isNoCctv = r.statusReport === 'TIDAK_ADA_CCTV';
          const lok = r.loketVal ?? r.totalLoket ?? 0;
          const man = r.manifestVal ?? r.totalManifest ?? 0;
          const cctv = isNoCctv ? 0 : (r.cctvVal ?? r.totalCctv ?? 0);
          if (!isOff) {
            sumLoket += lok;
            sumMan += man;
            sumCctv += cctv;
            sumPku += r.jumlahAkhirPku ?? 0;
            sumDmi += r.jumlahAkhirDumai ?? 0;
          }
          const unitLabel = r.armada
            ? `${r.armada.platNomor} - ${r.armada.namaArmada}`
            : `[BACKUP] ${r.backupArmadaLabel || 'Armada Backup'}`;
          const diffVal = isNoCctv ? null : (r.selisihTanya ?? r.selisihCctvManifest);
          return [
            String(idx + 1),
            formatDateOnly(r.tanggalPerjalanan),
            { text: unitLabel, bold: true },
            r.arahRute || r.trayek.kodeTrayek,
            r.namaSopir || '-',
            r.jamKeberangkatan,
            String(lok),
            { text: String(man), bold: true },
            isNoCctv ? '-' : String(cctv),
            { text: diffVal === null ? '-' : String(diffVal), ...diffStyle(diffVal) },
            { text: formatStatusLabel(r.statusReport), ...statusStyle(r.statusReport) },
            r.jumlahAkhirPku !== null && r.jumlahAkhirPku !== undefined ? String(r.jumlahAkhirPku) : '-',
            r.jumlahAkhirDumai !== null && r.jumlahAkhirDumai !== undefined ? String(r.jumlahAkhirDumai) : '-',
            r.catatan ? r.catatan.replace(/\r?\n/g, '; ') : '',
          ];
        });

        drawBorderedTable(ctx, {
          y,
          columns: [
            { label: 'No', w: 22, align: 'center' },
            { label: 'Tanggal', w: 54, align: 'center' },
            { label: 'Plat & Armada', w: 138, align: 'left' },
            { label: 'Rute', w: 66, align: 'center' },
            { label: 'Driver', w: 64, align: 'left' },
            { label: 'Jam', w: 36, align: 'center' },
            { label: 'Loket', w: 32, align: 'center' },
            { label: 'Man', w: 32, align: 'center' },
            { label: 'CCTV', w: 32, align: 'center' },
            { label: '?', w: 24, align: 'center' },
            { label: 'Keterangan', w: 86, align: 'center' },
            { label: 'Akhir PKU', w: 42, align: 'center' },
            { label: 'Akhir DMI', w: 42, align: 'center' },
            { label: 'Catatan', w: 110, align: 'left' },
          ],
          rows: tableRows,
          footerRow: [
            '', '', `TOTAL (${rows.length} trip)`, '', '', '',
            String(sumLoket), String(sumMan), String(sumCctv), '', '', String(sumPku), String(sumDmi), '',
          ],
          rowH: 16,
          headerH: 19,
          fontSize: 6.4,
          headerFontSize: 6.5,
        });
      }

      await finalizeTamPdf(ctx);
      return;
    }

    // XLSX Export (Data Only — Merged PO TAM Letterhead, Clean Columns & Totals)
    const wb = XLSX.utils.book_new();
    if (isAkap) {
      let totMan = 0;
      let totAkhir = 0;
      const headers = [
        'No', 'Tanggal', 'Seri', 'Plat Nomor & Armada', 'Rute', 'Crew', 'Jam', 'Manifest',
        'Titik 1', 'Titik 2', 'Titik 3', 'Titik 4', 'Titik 5', 'Titik 6', '?', 'Keterangan', 'Jumlah Akhir', 'Catatan',
      ];
      const aoa: (string | number)[][] = [
        ['PT. TUNAS ANTARNUSA MUDA (PO TAM)'],
        [`REPORT PENUMPANG AKAP — ${periodeLabel}`],
        [],
        headers,
      ];
      rows.forEach((r, idx) => {
        const isOff = r.statusReport === 'PERJALANAN_OFF';
        const isNoCctv = r.statusReport === 'TIDAK_ADA_CCTV';
        const man = r.manifestVal ?? r.totalManifest ?? 0;
        const akhir = isOff ? 0 : (r.jumlahAkhirPku ?? man);
        if (!isOff) {
          totMan += man;
          totAkhir += akhir;
        }
        const titiks = (r.titiks || []).slice().sort((a, b) => a.urutan - b.urutan);
        aoa.push([
          idx + 1,
          formatDateOnly(r.tanggalPerjalanan),
          r.katalogKelas?.kodeSeri ?? '-',
          r.armada ? `${r.armada.platNomor} - ${r.armada.namaArmada}` : r.backupArmadaLabel || 'Armada Backup',
          r.arahRute || r.trayek.kodeTrayek,
          r.namaSopir,
          r.jamKeberangkatan,
          man,
          ...Array.from({ length: 6 }, (_, i) => {
            const t = titiks[i];
            return isNoCctv ? '-' : t ? `${t.kodeTitik || t.namaTitik}: ${t.jumlahCctv}` : '-';
          }),
          isNoCctv ? '-' : (r.selisihTanya ?? r.selisihCctvManifest),
          formatStatusLabel(r.statusReport),
          akhir,
          r.catatan ?? '',
        ]);
      });
      aoa.push(['', '', '', `TOTAL (${rows.length} trip)`, '', '', '', totMan, '', '', '', '', '', '', '', '', totAkhir, '']);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
      ];
      ws['!cols'] = [
        { wch: 5 }, { wch: 12 }, { wch: 9 }, { wch: 28 }, { wch: 22 }, { wch: 16 }, { wch: 8 }, { wch: 10 },
        { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
        { wch: 6 }, { wch: 18 }, { wch: 12 }, { wch: 28 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Report AKAP');
    } else {
      let totLoket = 0;
      let totMan = 0;
      let totCctv = 0;
      let totPku = 0;
      let totDmi = 0;
      const headers = [
        'No', 'Tanggal', 'Plat Nomor & Armada', 'Rute', 'Driver', 'Jam',
        'Loket', 'Manifest', 'CCTV', '?', 'Keterangan', 'Akhir PKU', 'Akhir Dumai', 'Catatan',
      ];
      const aoa: (string | number)[][] = [
        ['PT. TUNAS ANTARNUSA MUDA (PO TAM)'],
        [`REPORT PENUMPANG ${jenisLabel} — ${periodeLabel}`],
        [],
        headers,
      ];
      rows.forEach((r, idx) => {
        const isOff = r.statusReport === 'PERJALANAN_OFF';
        const isNoCctv = r.statusReport === 'TIDAK_ADA_CCTV';
        const lok = r.loketVal ?? r.totalLoket ?? 0;
        const man = r.manifestVal ?? r.totalManifest ?? 0;
        const cctv = isNoCctv ? 0 : (r.cctvVal ?? r.totalCctv ?? 0);
        if (!isOff) {
          totLoket += lok;
          totMan += man;
          totCctv += cctv;
          totPku += r.jumlahAkhirPku ?? 0;
          totDmi += r.jumlahAkhirDumai ?? 0;
        }
        aoa.push([
          idx + 1,
          formatDateOnly(r.tanggalPerjalanan),
          r.armada ? `${r.armada.platNomor} - ${r.armada.namaArmada}` : r.backupArmadaLabel || 'Armada Backup',
          r.arahRute || r.trayek.kodeTrayek,
          r.namaSopir,
          r.jamKeberangkatan,
          lok,
          man,
          isNoCctv ? '-' : cctv,
          isNoCctv ? '-' : (r.selisihTanya ?? r.selisihCctvManifest),
          formatStatusLabel(r.statusReport),
          r.jumlahAkhirPku ?? '',
          r.jumlahAkhirDumai ?? '',
          r.catatan ?? '',
        ]);
      });
      aoa.push(['', '', `TOTAL (${rows.length} trip)`, '', '', '', totLoket, totMan, totCctv, '', '', totPku, totDmi, '']);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
      ];
      ws['!cols'] = [
        { wch: 5 }, { wch: 12 }, { wch: 28 }, { wch: 14 }, { wch: 16 }, { wch: 9 },
        { wch: 8 }, { wch: 10 }, { wch: 8 }, { wch: 6 }, { wch: 18 }, { wch: 10 }, { wch: 12 }, { wch: 28 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Report AKDP');
    }

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const fileSlug = `${jenisLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${tanggalStr ? `-${tanggalStr}` : ''}`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="report-penumpang-${fileSlug}.xlsx"`);
    res.send(buf);
  })
);

// =========================================================
// MODE INPUT HARIAN SPREADSHEET-STYLE
// =========================================================

const checkpointSchema = z.object({
  urutan: z.coerce.number().int().min(1).max(12),
  kodeTitik: z.string().min(1).max(20),
  namaTitik: z.string().min(1).max(100),
  jumlahCctv: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
});

const dailyGridRowSchema = z
  .object({
    id: z.coerce.number().int().positive().optional().nullable(),
    slotUrutan: z.coerce.number().int().min(1),
    armadaId: z.coerce.number().int().positive().optional().nullable(),
    isBackupArmada: z.boolean().optional().default(false),
    backupArmadaLabel: z.string().max(150).optional().nullable(),
    seriKode: z.string().max(30).optional().nullable(),
    arahRute: z.string().min(2).max(40),
    namaSopir: z.string().max(120).optional().default(''),
    jamKeberangkatan: z.string().min(1, 'Jam keberangkatan wajib diisi').max(15),
    loketVal: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    manifestVal: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    cctvVal: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    selisihTanya: z.union([z.coerce.number().int(), z.literal(''), z.null()]).optional(),
    jumlahNumpangTransit: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    jumlahAkhir: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    jumlahAkhirPku: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    jumlahAkhirDumai: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    checkpoints: z.array(checkpointSchema).optional(),
    warnaStatus: z.enum(['HIJAU', 'KUNING', 'MERAH', 'PUTIH']).optional(),
    manualColor: z.boolean().optional().default(false),
    statusReport: z
      .enum([
        'BELUM_DIPERIKSA',
        'SEDANG_DIPERIKSA',
        'OKE',
        'NUMPANG_TRANSIT',
        'TIDAK_ADA_SJ',
        'TIDAK_ADA_CCTV',
        'MANIFEST_BELUM_FIX',
        'TIDAK_ADA_KETERANGAN',
        'PERLU_INVESTIGASI',
        'ADA_PELANGGARAN',
        'PERJALANAN_OFF',
        'SELESAI',
      ])
      .default('BELUM_DIPERIKSA'),
    catatan: z.string().optional().nullable(),
  })
  .refine(
    (v) => Boolean(v.armadaId) || (Boolean(v.isBackupArmada) && Boolean(v.backupArmadaLabel?.trim())),
    { message: 'Pilih armada master atau isi label armada backup/pariwisata.' }
  );

const dailyDraftRowSchema = z.object({
  localId: z.string().max(80).optional(),
  slotUrutan: z.coerce.number().int().min(1),
  seriKode: z.string().max(30).optional().nullable(),
  seriGroupId: z.string().max(40).optional().nullable(),
  arahRute: z.string().max(40).default('PKU - DUMAI'),
  namaSopir: z.string().max(120).optional().default(''),
  jamKeberangkatan: z.string().max(15).default('06.30'),
  loketVal: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
  manifestVal: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
  cctvVal: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
  selisihTanya: z.union([z.coerce.number().int(), z.literal(''), z.null()]).optional(),
  jumlahNumpangTransit: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
  jumlahAkhir: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
  jumlahAkhirPku: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
  jumlahAkhirDumai: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
  checkpoints: z.array(checkpointSchema).optional(),
  warnaStatus: z.enum(['HIJAU', 'KUNING', 'MERAH', 'PUTIH']).optional().default('PUTIH'),
  manualColor: z.boolean().optional().default(false),
  statusReport: z.string().max(40).optional().default('BELUM_DIPERIKSA'),
  catatan: z.string().optional().nullable(),
});

const dailySheetSaveSchema = z.object({
  jenisTrayek: z.enum(['AKDP', 'AKAP']).default('AKDP'),
  tanggalPerjalanan: z.string().min(8),
  rows: z.array(dailyGridRowSchema),
  draftRows: z.array(dailyDraftRowSchema).optional().default([]),
  deletedIds: z.array(z.coerce.number().int().positive()).optional().default([]),
  manualManifest: z
    .object({
      manifestPku: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
      manifestDumai: z.union([z.coerce.number().int().min(0), z.literal(''), z.null()]).optional(),
    })
    .optional(),
});

function parseManualManifestValue(val: unknown): number | null {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}

router.get(
  '/daily-sheet',
  requirePermission('report.view'),
  asyncHandler(async (req, res) => {
    const jenisTrayek = (req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined) || 'AKDP';
    const tanggalStr = (req.query.tanggal as string | undefined) || new Date().toISOString().slice(0, 10);
    const tgl = parseDateOnly(tanggalStr);
    if (!tgl) throw new AppError('Format tanggal tidak valid.', 400);
    const manifestSettingKey = `daily_manifest_${jenisTrayek}_${formatDateOnly(tgl)}`;
    const draftSettingKey = `daily_draft_${jenisTrayek}_${formatDateOnly(tgl)}`;

    const [rows, driverRows, manifestSetting, draftSetting] = await Promise.all([
      prisma.reportPenumpang.findMany({
        where: { deletedAt: null, jenisTrayek, tanggalPerjalanan: tgl },
        include: {
          armada: { select: { id: true, platNomor: true, namaArmada: true, namaSopir: true, jenisTrayek: true, kapasitasKursi: true } },
          trayek: { select: { id: true, kodeTrayek: true, namaTrayek: true } },
          katalogKelas: { select: { id: true, kodeSeri: true, namaSeri: true, warnaBadge: true } },
          pelanggaran: { select: { id: true, nomorLaporan: true, status: true } },
          titiks: { orderBy: { urutan: 'asc' } },
          details: {
            where: { tipe: { in: ['ATTACHMENT', 'BUKTI_CEK'] } },
            select: {
              id: true,
              tipe: true,
              judul: true,
              fileName: true,
              mimeType: true,
              fileSize: true,
              createdByNama: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: [{ slotUrutan: 'asc' }, { jamKeberangkatan: 'asc' }, { id: 'asc' }],
      }),
      prisma.reportPenumpang.findMany({
        where: { deletedAt: null, jenisTrayek },
        select: { namaSopir: true },
        distinct: ['namaSopir'],
        take: 150,
      }),
      prisma.systemSetting.findUnique({ where: { key: manifestSettingKey } }),
      prisma.systemSetting.findUnique({ where: { key: draftSettingKey } }),
    ]);

    const draftRows = Array.isArray(draftSetting?.value) ? draftSetting!.value : [];

    const rawManual = (manifestSetting?.value ?? null) as { manifestPku?: number | null; manifestDumai?: number | null } | null;
    const manualManifest = {
      manifestPku: rawManual?.manifestPku ?? null,
      manifestDumai: rawManual?.manifestDumai ?? null,
    };

    const normalized = rows.map((r, idx) => ({
      ...r,
      slotUrutan: r.slotUrutan ?? idx + 1,
      arahRute: r.arahRute || r.trayek.kodeTrayek.replace('-', ' - '),
      loketVal: r.loketVal ?? r.totalLoket,
      manifestVal: r.manifestVal ?? r.totalManifest,
      cctvVal: r.statusReport === 'TIDAK_ADA_CCTV' ? null : (r.cctvVal ?? r.totalCctv),
      selisihTanya: r.statusReport === 'TIDAK_ADA_CCTV' ? null : r.selisihTanya,
    }));

    const summary = summarizeDailySheet(
      normalized.map((r) => ({
        armadaId: r.armadaId ?? 0,
        platNomor: r.armada?.platNomor || r.backupArmadaLabel?.split(' - ')[0]?.trim() || 'BACKUP',
        namaArmada: r.armada?.namaArmada || r.backupArmadaLabel || 'Armada Backup',
        arahRute: r.arahRute,
        manifestVal: r.manifestVal,
        jumlahAkhirPku: r.jumlahAkhirPku,
        jumlahAkhirDumai: r.jumlahAkhirDumai,
        statusReport: r.statusReport,
      }))
    );

    res.json({
      tanggal: formatDateOnly(tgl),
      jenisTrayek,
      rows: normalized,
      draftRows,
      summary,
      manualManifest,
      drivers: driverRows.map((d) => d.namaSopir).filter(Boolean).sort(),
    });
  })
);

router.post(
  '/daily-sheet/save',
  requirePermission('report.create'),
  validateBody(dailySheetSaveSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof dailySheetSaveSchema>;
    const tgl = parseDateOnly(payload.tanggalPerjalanan);
    if (!tgl) throw new AppError('Format tanggal perjalanan tidak valid.', 400);

    const [armadas, rawTrayeks, katalogKelasList] = await Promise.all([
      prisma.armada.findMany({ where: { deletedAt: null }, include: { armadaKelas: true, trayek: true } }),
      prisma.trayek.findMany({ where: { deletedAt: null } }),
      prisma.katalogKelas.findMany({ where: { deletedAt: null } }),
    ]);
    const trayeks = [...rawTrayeks];
    if (!trayeks.some((t) => t.jenisTrayek === payload.jenisTrayek)) {
      trayeks.push(await ensureDefaultTrayek(payload.jenisTrayek));
    }
    const armadaById = new Map(armadas.map((a) => [a.id, a]));
    const trayekByKode = new Map(trayeks.map((t) => [t.kodeTrayek.toUpperCase().replace(/\s+/g, ''), t]));
    const kelasByKode = new Map(katalogKelasList.map((k) => [k.kodeSeri.toUpperCase().replace(/\s+/g, ''), k]));

    const violationAlerts: string[] = [];

    await runTx(async (tx) => {
      if (payload.deletedIds.length > 0) {
        await tx.reportPenumpang.updateMany({
          where: { id: { in: payload.deletedIds } },
          data: { deletedAt: new Date() },
        });
      }

      for (let idx = 0; idx < payload.rows.length; idx++) {
        const r = payload.rows[idx];
        const isBackup = Boolean(r.isBackupArmada && !r.armadaId);
        const armada = r.armadaId ? armadaById.get(r.armadaId) : undefined;
        if (!isBackup && !armada) continue;

        const cleanKode = r.arahRute.toUpperCase().replace(/\s+/g, '');
        const defaultTrayek =
          trayekByKode.get(cleanKode) ||
          armada?.trayek ||
          trayeks.find((t) => t.jenisTrayek === payload.jenisTrayek) ||
          trayeks[0];
        if (!defaultTrayek) continue;

        const isAkapCheckpoints =
          payload.jenisTrayek === 'AKAP' && Array.isArray(r.checkpoints) && r.checkpoints.length > 0;
        const unitDisplay = armada?.platNomor || r.backupArmadaLabel || 'ARMADA BACKUP';

        const kelasFromCode = r.seriKode
          ? kelasByKode.get(r.seriKode.toUpperCase().replace(/\s+/g, '')) ?? null
          : null;
        const resolvedKatalogKelasId =
          (armada?.jenisTrayek || payload.jenisTrayek) === 'AKAP'
            ? armada?.armadaKelas?.katalogKelasId ?? kelasFromCode?.id ?? null
            : null;

        if (isAkapCheckpoints) {
          const akapCalc = computeAkapGridRow({
            arahRute: r.arahRute,
            manifestVal: r.manifestVal === '' ? null : (r.manifestVal ?? null),
            checkpoints: r.checkpoints,
            selisihTanya: r.selisihTanya === '' ? null : (r.selisihTanya ?? null),
            jumlahNumpangTransit: r.jumlahNumpangTransit === '' ? null : (r.jumlahNumpangTransit ?? null),
            jumlahAkhir: r.jumlahAkhir === '' ? null : (r.jumlahAkhir ?? null),
            statusReport: r.statusReport,
            warnaStatus: r.warnaStatus,
            manualColor: r.manualColor,
          });

          if (akapCalc.tingkatAnomali === 'INDIKASI_PELANGGARAN') {
            violationAlerts.push(`${unitDisplay} (${r.jamKeberangkatan})`);
          }

          const isFinal =
            akapCalc.warnaStatus === 'HIJAU' ||
            akapCalc.warnaStatus === 'MERAH' ||
            ['OKE', 'SELESAI', 'ADA_PELANGGARAN'].includes(r.statusReport);

          const akapCommonData = {
            jenisTrayek: 'AKAP' as const,
            tanggalPerjalanan: tgl,
            jamKeberangkatan: r.jamKeberangkatan.trim(),
            slotUrutan: r.slotUrutan || idx + 1,
            arahRute: akapCalc.arahRute,
            warnaStatus: akapCalc.warnaStatus,
            loketVal: null,
            manifestVal: akapCalc.manifestVal,
            cctvVal: akapCalc.cctvVal,
            selisihTanya: akapCalc.selisihTanya,
            jumlahNumpangTransit: akapCalc.jumlahNumpangTransit,
            jumlahAkhirPku: akapCalc.jumlahAkhirPku,
            jumlahAkhirDumai: null,
            armadaId: isBackup ? null : armada!.id,
            isBackupArmada: isBackup,
            backupArmadaLabel: isBackup ? (r.backupArmadaLabel?.trim() || 'Armada Backup') : null,
            trayekId: defaultTrayek.id,
            katalogKelasId: resolvedKatalogKelasId,
            namaSopir: r.namaSopir.trim(),
            picMonitoringId: req.user!.id,
            picMonitoringNama: req.user!.fullName,
            totalLoket: akapCalc.totalLoket,
            totalManifest: akapCalc.totalManifest,
            totalCctv: akapCalc.totalCctv,
            selisihCctvManifest: akapCalc.selisihCctvManifest,
            selisihManifestLoket: akapCalc.selisihManifestLoket,
            selisihCctvLoket: akapCalc.selisihCctvLoket,
            tingkatAnomali: akapCalc.tingkatAnomali,
            indikasiPesan: akapCalc.indikasiPesan,
            statusReport: r.statusReport,
            isFinal,
            catatan: r.catatan ?? null,
          };

          if (r.id) {
            await tx.reportPenumpang.update({
              where: { id: r.id },
              data: akapCommonData,
            });
            await tx.reportPenumpangTitik.deleteMany({ where: { reportId: r.id } });
            await tx.reportPenumpangTitik.createMany({
              data: akapCalc.titiks.map((t) => ({ reportId: r.id!, ...t })),
            });
          } else {
            const nomorReport = generateDocCode('DS-AKAP', tgl);
            await tx.reportPenumpang.create({
              data: {
                nomorReport,
                ...akapCommonData,
                createdById: req.user!.id,
                titiks: {
                  create: akapCalc.titiks,
                },
                details: {
                  create: {
                    tipe: 'HISTORY',
                    judul: 'Disimpan via Input Harian AKAP (6 Titik CCTV)',
                    catatan: `Arah: ${akapCalc.arahRute}, Status: ${r.statusReport}`,
                    createdByNama: req.user!.fullName,
                  },
                },
              },
            });
          }
          continue;
        }

        const calc = computeDailyGridRow({
          arahRute: r.arahRute,
          loketVal: r.loketVal === '' ? null : (r.loketVal ?? null),
          manifestVal: r.manifestVal === '' ? null : (r.manifestVal ?? null),
          cctvVal: r.cctvVal === '' ? null : (r.cctvVal ?? null),
          selisihTanya: r.selisihTanya === '' ? null : (r.selisihTanya ?? null),
          jumlahNumpangTransit: r.jumlahNumpangTransit === '' ? null : (r.jumlahNumpangTransit ?? null),
          jumlahAkhirPku: r.jumlahAkhirPku === '' ? null : (r.jumlahAkhirPku ?? null),
          jumlahAkhirDumai: r.jumlahAkhirDumai === '' ? null : (r.jumlahAkhirDumai ?? null),
          statusReport: r.statusReport,
          warnaStatus: r.warnaStatus,
          manualColor: r.manualColor,
        });

        if (calc.tingkatAnomali === 'INDIKASI_PELANGGARAN') {
          violationAlerts.push(`${unitDisplay} (${r.jamKeberangkatan})`);
        }

        const isFinal = calc.warnaStatus === 'HIJAU' || calc.warnaStatus === 'MERAH' || ['OKE', 'SELESAI', 'ADA_PELANGGARAN'].includes(r.statusReport);

        const commonData = {
          jenisTrayek: armada?.jenisTrayek || payload.jenisTrayek,
          tanggalPerjalanan: tgl,
          jamKeberangkatan: r.jamKeberangkatan.trim(),
          slotUrutan: r.slotUrutan || idx + 1,
          arahRute: calc.arahRute,
          warnaStatus: calc.warnaStatus,
          loketVal: calc.loketVal,
          manifestVal: calc.manifestVal,
          cctvVal: calc.cctvVal,
          selisihTanya: calc.selisihTanya,
          jumlahNumpangTransit: calc.jumlahNumpangTransit,
          jumlahAkhirPku: calc.jumlahAkhirPku,
          jumlahAkhirDumai: calc.jumlahAkhirDumai,
          armadaId: isBackup ? null : armada!.id,
          isBackupArmada: isBackup,
          backupArmadaLabel: isBackup ? (r.backupArmadaLabel?.trim() || 'Armada Backup') : null,
          trayekId: defaultTrayek.id,
          katalogKelasId: armada?.jenisTrayek === 'AKAP' ? armada.armadaKelas?.katalogKelasId ?? null : null,
          namaSopir: r.namaSopir.trim(),
          picMonitoringId: req.user!.id,
          picMonitoringNama: req.user!.fullName,
          totalLoket: calc.totalLoket,
          totalManifest: calc.totalManifest,
          totalCctv: calc.totalCctv,
          selisihCctvManifest: calc.selisihCctvManifest,
          selisihManifestLoket: calc.selisihManifestLoket,
          selisihCctvLoket: calc.selisihCctvLoket,
          tingkatAnomali: calc.tingkatAnomali,
          indikasiPesan: calc.indikasiPesan,
          statusReport: r.statusReport,
          isFinal,
          catatan: r.catatan ?? null,
        };

        if (r.id) {
          await tx.reportPenumpang.update({
            where: { id: r.id },
            data: commonData,
          });
          await tx.reportPenumpangTitik.deleteMany({ where: { reportId: r.id } });
          await tx.reportPenumpangTitik.create({
            data: {
              reportId: r.id,
              urutan: 1,
              namaTitik: calc.checkpointNama,
              isTransit: false,
              jumlahLoket: calc.totalLoket,
              jumlahManifest: calc.totalManifest,
              jumlahCctv: calc.totalCctv,
              selisihCctvManifest: calc.selisihCctvManifest,
              selisihManifestLoket: calc.selisihManifestLoket,
              selisihCctvLoket: calc.selisihCctvLoket,
            },
          });
        } else {
          const nomorReport = generateDocCode(
            (armada?.jenisTrayek || payload.jenisTrayek) === 'AKAP' ? 'DS-AKAP' : 'DS-AKDP',
            tgl
          );
          await tx.reportPenumpang.create({
            data: {
              nomorReport,
              ...commonData,
              createdById: req.user!.id,
              titiks: {
                create: {
                  urutan: 1,
                  namaTitik: calc.checkpointNama,
                  isTransit: false,
                  jumlahLoket: calc.totalLoket,
                  jumlahManifest: calc.totalManifest,
                  jumlahCctv: calc.totalCctv,
                  selisihCctvManifest: calc.selisihCctvManifest,
                  selisihManifestLoket: calc.selisihManifestLoket,
                  selisihCctvLoket: calc.selisihCctvLoket,
                },
              },
              details: {
                create: {
                  tipe: 'HISTORY',
                  judul: 'Disimpan via Input Harian (Sheet)',
                  catatan: `Arah: ${calc.arahRute}, Status: ${r.statusReport}`,
                  createdByNama: req.user!.fullName,
                },
              },
            },
          });
        }
      }
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'SAVE_DAILY_SHEET',
        module: 'report_penumpang',
        entityType: 'ReportPenumpang',
        entityId: `${payload.jenisTrayek}-${formatDateOnly(tgl)}`,
        description: `Menyimpan ${payload.rows.length} baris Report Harian ${payload.jenisTrayek} tanggal ${formatDateOnly(tgl)}.`,
      },
      req
    );

    if (violationAlerts.length > 0) {
      await createNotification({
        type: 'DANGER',
        module: 'report_penumpang',
        title: `Indikasi Pelanggaran (${violationAlerts.length} Trip)`,
        message: `Terdapat selisih/pelanggaran pada input harian ${formatDateOnly(tgl)}: ${violationAlerts.slice(0, 3).join(', ')}.`,
        linkPath: `/report-penumpang?tab=${payload.jenisTrayek}`,
      });
    }

    const manifestSettingKey = `daily_manifest_${payload.jenisTrayek}_${formatDateOnly(tgl)}`;
    let savedManualManifest: { manifestPku: number | null; manifestDumai: number | null } | undefined;
    if (payload.manualManifest) {
      savedManualManifest = {
        manifestPku: parseManualManifestValue(payload.manualManifest.manifestPku),
        manifestDumai: parseManualManifestValue(payload.manualManifest.manifestDumai),
      };
      await prisma.systemSetting.upsert({
        where: { key: manifestSettingKey },
        update: {
          value: savedManualManifest,
          updatedBy: req.user!.fullName,
        },
        create: {
          key: manifestSettingKey,
          category: 'daily_manifest',
          description: `Manifest manual dari Rongrit (${payload.jenisTrayek} ${formatDateOnly(tgl)})`,
          value: savedManualManifest,
          updatedBy: req.user!.fullName,
        },
      });
    }

    const draftSettingKey = `daily_draft_${payload.jenisTrayek}_${formatDateOnly(tgl)}`;
    const savedDraftRows = payload.draftRows || [];
    if (savedDraftRows.length > 0) {
      await prisma.systemSetting.upsert({
        where: { key: draftSettingKey },
        update: {
          value: savedDraftRows as unknown as Prisma.InputJsonValue,
          updatedBy: req.user!.fullName,
        },
        create: {
          key: draftSettingKey,
          category: 'daily_draft',
          description: `Draft slot jadwal harian (${payload.jenisTrayek} ${formatDateOnly(tgl)})`,
          value: savedDraftRows as unknown as Prisma.InputJsonValue,
          updatedBy: req.user!.fullName,
        },
      });
    } else {
      await prisma.systemSetting.deleteMany({ where: { key: draftSettingKey } });
    }

    const updatedRows = await prisma.reportPenumpang.findMany({
      where: { deletedAt: null, jenisTrayek: payload.jenisTrayek, tanggalPerjalanan: tgl },
      include: {
        armada: { select: { id: true, platNomor: true, namaArmada: true, namaSopir: true, jenisTrayek: true, kapasitasKursi: true } },
        trayek: { select: { id: true, kodeTrayek: true, namaTrayek: true } },
        katalogKelas: { select: { id: true, kodeSeri: true, namaSeri: true, warnaBadge: true } },
        pelanggaran: { select: { id: true, nomorLaporan: true, status: true } },
        titiks: { orderBy: { urutan: 'asc' } },
        details: {
          where: { tipe: { in: ['ATTACHMENT', 'BUKTI_CEK'] } },
          select: {
            id: true,
            tipe: true,
            judul: true,
            fileName: true,
            mimeType: true,
            fileSize: true,
            createdByNama: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ slotUrutan: 'asc' }, { jamKeberangkatan: 'asc' }, { id: 'asc' }],
    });

    const summary = summarizeDailySheet(
      updatedRows.map((r) => ({
        armadaId: r.armadaId ?? 0,
        platNomor: r.armada?.platNomor || r.backupArmadaLabel?.split(' - ')[0]?.trim() || 'BACKUP',
        namaArmada: r.armada?.namaArmada || r.backupArmadaLabel || 'Armada Backup',
        arahRute: r.arahRute,
        manifestVal: r.manifestVal,
        jumlahAkhirPku: r.jumlahAkhirPku,
        jumlahAkhirDumai: r.jumlahAkhirDumai,
        statusReport: r.statusReport,
      }))
    );

    res.json({
      message: `Berhasil menyimpan ${payload.rows.length} trip & ${savedDraftRows.length} slot jadwal.`,
      tanggal: formatDateOnly(tgl),
      rows: updatedRows,
      draftRows: savedDraftRows,
      summary,
      ...(savedManualManifest ? { manualManifest: savedManualManifest } : {}),
    });
  })
);

router.get(
  '/:id',
  requirePermission('report.view'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = await prisma.reportPenumpang.findFirst({
      where: { id, deletedAt: null },
      include: {
        armada: true,
        trayek: { include: { titikPemeriksaan: { orderBy: { urutan: 'asc' } } } },
        katalogKelas: true,
        titiks: { orderBy: { urutan: 'asc' } },
        details: { orderBy: { createdAt: 'desc' } },
        pelanggaran: { select: { id: true, nomorLaporan: true, status: true, jenisPelanggaran: true } },
        buktiLinks: {
          include: {
            buktiCctv: {
              select: {
                id: true,
                kodeBukti: true,
                judul: true,
                tanggalKejadian: true,
                files: { select: { id: true, originalName: true, kategori: true, fileSize: true } },
                shareTokens: { where: { isRevoked: false }, select: { token: true, isActive: true, expiresAt: true }, take: 1 },
              },
            },
          },
        },
      },
    });
    if (!data) throw new AppError('Report penumpang tidak ditemukan.', 404);
    res.json({ data });
  })
);

router.post(
  '/',
  requirePermission('report.create'),
  validateBody(reportSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof reportSchema>;
    const armada = await prisma.armada.findFirst({
      where: { id: payload.armadaId, deletedAt: null },
      include: { armadaKelas: true, trayek: true },
    });
    if (!armada) throw new AppError('Armada tidak ditemukan di master armada.', 400);

    const tgl = parseDateOnly(payload.tanggalPerjalanan);
    if (!tgl) throw new AppError('Format tanggal perjalanan tidak valid.', 400);

    const calc = calculateReportPenumpang(payload.titiks, payload.statusReport);
    const isFinal = payload.isFinal || ['OKE', 'SELESAI', 'ADA_PELANGGARAN'].includes(payload.statusReport);
    const nomorReport = generateDocCode(armada.jenisTrayek === 'AKAP' ? 'RP-AKAP' : 'RP-AKDP', tgl);

    const created = await prisma.reportPenumpang.create({
      data: {
        nomorReport,
        jenisTrayek: armada.jenisTrayek,
        tanggalPerjalanan: tgl,
        jamKeberangkatan: payload.jamKeberangkatan,
        armadaId: armada.id,
        trayekId: armada.trayekId,
        katalogKelasId: armada.jenisTrayek === 'AKAP' ? armada.armadaKelas?.katalogKelasId ?? null : null,
        namaSopir: payload.namaSopir.trim(),
        namaCrew: payload.namaCrew?.trim() || null,
        picMonitoringId: req.user!.id,
        picMonitoringNama: payload.picMonitoringNama?.trim() || req.user!.fullName,
        totalLoket: calc.totalLoket,
        totalManifest: calc.totalManifest,
        totalCctv: calc.totalCctv,
        selisihCctvManifest: calc.selisihCctvManifest,
        selisihManifestLoket: calc.selisihManifestLoket,
        selisihCctvLoket: calc.selisihCctvLoket,
        tingkatAnomali: calc.tingkatAnomali,
        indikasiPesan: calc.indikasiPesan,
        statusReport: payload.statusReport,
        isFinal,
        catatan: payload.catatan ?? null,
        hasilPemeriksaan: payload.hasilPemeriksaan ?? null,
        createdById: req.user!.id,
        titiks: {
          create: calc.titiks.map((t) => ({
            urutan: t.urutan,
            namaTitik: t.namaTitik.trim(),
            kodeTitik: t.kodeTitik ?? null,
            isTransit: t.isTransit,
            jumlahLoket: t.jumlahLoket,
            jumlahManifest: t.jumlahManifest,
            jumlahCctv: t.jumlahCctv,
            selisihCctvManifest: t.selisihCctvManifest,
            selisihManifestLoket: t.selisihManifestLoket,
            selisihCctvLoket: t.selisihCctvLoket,
            keterangan: t.keterangan ?? null,
          })),
        },
        details: {
          create: {
            tipe: 'HISTORY',
            judul: 'Report Penumpang Dibuat',
            catatan: `Status awal: ${payload.statusReport}. Selisih CCTV-Manifest: ${calc.selisihCctvManifest}.`,
            createdByNama: req.user!.fullName,
          },
        },
      },
      include: { armada: true, trayek: true, katalogKelas: true, titiks: { orderBy: { urutan: 'asc' } } },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_REPORT',
        module: 'report_penumpang',
        entityType: 'ReportPenumpang',
        entityId: created.nomorReport,
        description: `Input report penumpang ${created.nomorReport} (${armada.platNomor}). Selisih CCTV-Manifest: ${calc.selisihCctvManifest}.`,
      },
      req
    );

    if (calc.tingkatAnomali === 'INDIKASI_PELANGGARAN') {
      await createNotification({
        type: 'DANGER',
        module: 'report_penumpang',
        title: `Selisih CCTV > Manifest (+${calc.selisihCctvManifest})`,
        message: `${armada.platNomor} (${created.nomorReport}): ${calc.indikasiPesan}`,
        linkPath: `/report-penumpang?tab=${armada.jenisTrayek}&highlight=${created.id}`,
      });
    } else if (payload.statusReport === 'BELUM_DIPERIKSA') {
      await createNotification({
        type: 'WARNING',
        module: 'report_penumpang',
        title: 'Report Penumpang Belum Diperiksa',
        message: `${armada.platNomor} (${created.nomorReport}) menunggu pemeriksaan CCTV.`,
        linkPath: `/report-penumpang?tab=${armada.jenisTrayek}&highlight=${created.id}`,
      });
    }

    res.status(201).json({ data: created });
  })
);

router.put(
  '/:id',
  requirePermission('report.update'),
  validateBody(reportSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof reportSchema>;

    const existing = await prisma.reportPenumpang.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Report penumpang tidak ditemukan.', 404);

    const armada = await prisma.armada.findFirst({
      where: { id: payload.armadaId, deletedAt: null },
      include: { armadaKelas: true },
    });
    if (!armada) throw new AppError('Armada tidak ditemukan.', 400);

    const tgl = parseDateOnly(payload.tanggalPerjalanan);
    if (!tgl) throw new AppError('Format tanggal perjalanan tidak valid.', 400);

    const calc = calculateReportPenumpang(payload.titiks, payload.statusReport);
    const isFinal = payload.isFinal || ['OKE', 'SELESAI', 'ADA_PELANGGARAN'].includes(payload.statusReport);

    const updated = await runTx(async (tx) => {
      await tx.reportPenumpangTitik.deleteMany({ where: { reportId: id } });
      await tx.reportPenumpangDetail.create({
        data: {
          reportId: id,
          tipe: 'HISTORY',
          judul: 'Report Diperbarui',
          catatan: `Status: ${existing.statusReport} -> ${payload.statusReport}. Selisih CCTV-Manifest: ${calc.selisihCctvManifest}.`,
          changesJson: {
            sebelum: { status: existing.statusReport, cctv: existing.totalCctv, manifest: existing.totalManifest },
            sesudah: { status: payload.statusReport, cctv: calc.totalCctv, manifest: calc.totalManifest },
          },
          createdByNama: req.user!.fullName,
        },
      });

      return tx.reportPenumpang.update({
        where: { id },
        data: {
          jenisTrayek: armada.jenisTrayek,
          tanggalPerjalanan: tgl,
          jamKeberangkatan: payload.jamKeberangkatan,
          armadaId: armada.id,
          trayekId: armada.trayekId,
          katalogKelasId: armada.jenisTrayek === 'AKAP' ? armada.armadaKelas?.katalogKelasId ?? null : null,
          namaSopir: payload.namaSopir.trim(),
          namaCrew: payload.namaCrew?.trim() || null,
          picMonitoringNama: payload.picMonitoringNama?.trim() || existing.picMonitoringNama,
          totalLoket: calc.totalLoket,
          totalManifest: calc.totalManifest,
          totalCctv: calc.totalCctv,
          selisihCctvManifest: calc.selisihCctvManifest,
          selisihManifestLoket: calc.selisihManifestLoket,
          selisihCctvLoket: calc.selisihCctvLoket,
          tingkatAnomali: calc.tingkatAnomali,
          indikasiPesan: calc.indikasiPesan,
          statusReport: payload.statusReport,
          isFinal,
          catatan: payload.catatan ?? null,
          hasilPemeriksaan: payload.hasilPemeriksaan ?? null,
          titiks: {
            create: calc.titiks.map((t) => ({
              urutan: t.urutan,
              namaTitik: t.namaTitik.trim(),
              kodeTitik: t.kodeTitik ?? null,
              isTransit: t.isTransit,
              jumlahLoket: t.jumlahLoket,
              jumlahManifest: t.jumlahManifest,
              jumlahCctv: t.jumlahCctv,
              selisihCctvManifest: t.selisihCctvManifest,
              selisihManifestLoket: t.selisihManifestLoket,
              selisihCctvLoket: t.selisihCctvLoket,
              keterangan: t.keterangan ?? null,
            })),
          },
        },
        include: { armada: true, trayek: true, katalogKelas: true, titiks: { orderBy: { urutan: 'asc' } } },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_REPORT',
        module: 'report_penumpang',
        entityType: 'ReportPenumpang',
        entityId: updated.nomorReport,
        description: `Memperbarui report ${updated.nomorReport} (${armada.platNomor}).`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.post(
  '/:id/escalate',
  requirePermission('report.escalate'),
  validateBody(escalateSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof escalateSchema>;

    const report = await prisma.reportPenumpang.findFirst({
      where: { id, deletedAt: null },
      include: { armada: true, trayek: true, pelanggaran: true },
    });
    if (!report) throw new AppError('Report penumpang tidak ditemukan.', 404);
    if (!report.armadaId || !report.armada) {
      throw new AppError(
        'Report armada backup (pariwisata) belum terdaftar di Master Armada. Silakan catat kasus melalui menu Rekap Pelanggaran secara manual.',
        400
      );
    }
    if (report.pelanggaran) {
      throw new AppError(
        `Report ini sudah pernah dieskalasi ke Rekap Pelanggaran (${report.pelanggaran.nomorLaporan}). Tidak boleh duplikat.`,
        409
      );
    }

    const nomorLaporan = generateDocCode(report.jenisTrayek === 'AKAP' ? 'PLG-AKAP' : 'PLG-AKDP', report.tanggalPerjalanan);
    const pelanggaran = await runTx(async (tx) => {
      const created = await tx.pelanggaran.create({
        data: {
          nomorLaporan,
          jenisTrayek: report.jenisTrayek,
          armadaId: report.armadaId!,
          reportPenumpangId: report.id,
          trayekId: report.trayekId,
          katalogKelasId: report.katalogKelasId,
          namaSopir: report.namaSopir,
          namaCrew: report.namaCrew,
          tanggalKejadian: report.tanggalPerjalanan,
          jamKeberangkatan: report.jamKeberangkatan,
          picMonitoringId: report.picMonitoringId,
          picMonitoringNama: report.picMonitoringNama,
          jenisPelanggaran: payload.jenisPelanggaran,
          jumlahPenumpangTerkait: payload.jumlahPenumpangTerkait ?? Math.max(0, report.selisihCctvManifest),
          lokasiKejadian: payload.lokasiKejadian || report.trayek.namaTrayek,
          selisihPenumpang: report.selisihCctvManifest,
          findingReport: payload.findingReport,
          actionPlan: payload.actionPlan,
          status: 'BELUM_SELESAI',
          createdById: req.user!.id,
          histories: {
            create: {
              action: 'ESCALATED_FROM_REPORT',
              statusSesudah: 'BELUM_SELESAI',
              catatan: `Dieskalasi otomatis dari Report Penumpang ${report.nomorReport}. ${payload.findingReport}`,
              createdByNama: req.user!.fullName,
            },
          },
        },
        include: { armada: true, trayek: true, katalogKelas: true },
      });

      await tx.reportPenumpang.update({
        where: { id: report.id },
        data: { statusReport: 'ADA_PELANGGARAN', isFinal: true },
      });

      await tx.reportPenumpangDetail.create({
        data: {
          reportId: report.id,
          tipe: 'HISTORY',
          judul: 'Dieskalasi ke Rekap Pelanggaran',
          catatan: `Nomor kasus: ${nomorLaporan} (${payload.jenisPelanggaran}).`,
          createdByNama: req.user!.fullName,
        },
      });

      return created;
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'ESCALATE_PELANGGARAN',
        module: 'pelanggaran',
        entityType: 'Pelanggaran',
        entityId: pelanggaran.nomorLaporan,
        description: `Eskalasi pelanggaran dari report ${report.nomorReport} -> ${pelanggaran.nomorLaporan} (${report.armada.platNomor}).`,
      },
      req
    );

    await createNotification({
      type: 'DANGER',
      module: 'pelanggaran',
      title: `Pelanggaran Baru: ${payload.jenisPelanggaran}`,
      message: `${report.armada.platNomor} (${pelanggaran.nomorLaporan}) dieskalasi dari ${report.nomorReport}.`,
      linkPath: `/pelanggaran?tab=${report.jenisTrayek}&highlight=${pelanggaran.id}`,
    });

    res.status(201).json({ data: pelanggaran });
  })
);

router.post(
  '/:id/attachments',
  requirePermission('report.update'),
  attachmentUpload.single('file'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!req.file) throw new AppError('File lampiran wajib dipilih.', 400);

    const report = await prisma.reportPenumpang.findFirst({ where: { id, deletedAt: null } });
    if (!report) throw new AppError('Report tidak ditemukan.', 404);

    const tipe: 'ATTACHMENT' | 'BUKTI_CEK' =
      req.body.tipe === 'BUKTI_CEK' ? 'BUKTI_CEK' : 'ATTACHMENT';
    const ext = path.extname(req.file.originalname).toLowerCase();

    if (tipe === 'BUKTI_CEK') {
      if (ext !== '.pdf') {
        throw new AppError('Bukti pengecekan hanya mendukung format file PDF.', 400);
      }
      if (!validateMagicBytes(req.file.buffer, 'DOKUMEN_PDF')) {
        throw new AppError('Isi file tidak sesuai format dokumen PDF.', 400);
      }
    } else {
      if (!['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        throw new AppError('Lampiran hanya mendukung format PDF atau gambar (JPG/PNG/WebP).', 400);
      }

      const kategoriMagic = ext === '.pdf' ? 'DOKUMEN_PDF' : 'IMAGE';
      if (!validateMagicBytes(req.file.buffer, kategoriMagic)) {
        throw new AppError('Isi file tidak sesuai format PDF atau gambar (JPG/PNG/WebP).', 400);
      }
    }

    const safeName = sanitizeFileName(req.file.originalname);
    const judul = String(req.body.judul || safeName).trim() || safeName;
    const useInlineDb = isCloudflareWorkers() && !getCfEnv()?.BUCKET;
    const maxInlineBytes = Math.floor(1.5 * 1024 * 1024);

    let storageKey: string;
    let fileSize: number;
    let changesJson: Prisma.InputJsonValue | undefined;

    if (useInlineDb) {
      if (req.file.buffer.length > maxInlineBytes) {
        throw new AppError(
          'Ukuran file terlalu besar untuk penyimpanan D1 (maks. 1,5 MB tanpa R2). Perkecil ukuran file atau aktifkan Cloudflare R2.',
          413
        );
      }
      storageKey = 'db-inline';
      fileSize = req.file.buffer.length;
      changesJson = { inlineBase64: req.file.buffer.toString('base64') };
    } else {
      const saved = await storage.saveBuffer(req.file.buffer, 'attachments', ext);
      storageKey = saved.storageKey;
      fileSize = saved.size;
    }

    const detail = await prisma.reportPenumpangDetail.create({
      data: {
        reportId: id,
        tipe,
        judul,
        catatan: req.body.catatan ? String(req.body.catatan) : null,
        fileName: safeName,
        storageKey,
        mimeType:
          tipe === 'BUKTI_CEK'
            ? 'application/pdf'
            : req.file.mimetype || (ext === '.pdf' ? 'application/pdf' : 'image/jpeg'),
        fileSize: BigInt(fileSize),
        ...(changesJson ? { changesJson } : {}),
        createdByNama: req.user!.fullName,
      },
      select: {
        id: true,
        tipe: true,
        judul: true,
        catatan: true,
        fileName: true,
        mimeType: true,
        fileSize: true,
        createdByNama: true,
        createdAt: true,
      },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: tipe === 'BUKTI_CEK' ? 'UPLOAD_BUKTI_CEK_PDF' : 'UPLOAD_SJ_ATTACHMENT',
        module: 'report_penumpang',
        entityType: 'ReportPenumpangDetail',
        entityId: detail.id,
        description: `Mengunggah ${tipe === 'BUKTI_CEK' ? 'bukti cek PDF' : 'dokumen'} "${judul}" (${safeName}) pada report ${report.nomorReport}.`,
      },
      req
    );

    res.status(201).json({ data: detail });
  })
);

router.get(
  '/attachments/:detailId/download',
  requirePermission('report.view'),
  asyncHandler(async (req, res) => {
    const detailId = Number(req.params.detailId);
    const detail = await prisma.reportPenumpangDetail.findUnique({ where: { id: detailId } });
    if (!detail || !detail.storageKey) throw new AppError('Lampiran tidak ditemukan.', 404);

    const inline = req.query.inline === '1' || req.query.inline === 'true';
    const disposition = inline ? 'inline' : 'attachment';
    const safeName = sanitizeFileName(detail.fileName || 'lampiran');

    if (detail.storageKey === 'db-inline') {
      const payload = detail.changesJson as { inlineBase64?: string } | null;
      if (!payload?.inlineBase64) {
        throw new AppError('Isi dokumen tidak tersedia di database.', 404);
      }
      const buf = Buffer.from(payload.inlineBase64, 'base64');
      res.setHeader('Content-Type', detail.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
      return;
    }

    const result = await storage.getReadStream(detail.storageKey);
    res.setHeader('Content-Type', detail.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.setHeader('Content-Length', String(result.totalSize));
    result.stream.pipe(res);
  })
);

router.delete(
  '/attachments/:detailId',
  requirePermission('report.update'),
  asyncHandler(async (req, res) => {
    const detailId = Number(req.params.detailId);
    const detail = await prisma.reportPenumpangDetail.findFirst({
      where: { id: detailId, tipe: { in: ['ATTACHMENT', 'BUKTI_CEK'] } },
      include: { report: { select: { nomorReport: true } } },
    });
    const isBuktiCek = detail?.tipe === 'BUKTI_CEK';
    if (!detail) throw new AppError('Dokumen lampiran tidak ditemukan.', 404);

    if (detail.storageKey && detail.storageKey !== 'db-inline') {
      await storage.deleteFile(detail.storageKey);
    }
    await prisma.reportPenumpangDetail.delete({ where: { id: detailId } });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: isBuktiCek ? 'DELETE_BUKTI_CEK_PDF' : 'DELETE_SJ_ATTACHMENT',
        module: 'report_penumpang',
        entityType: 'ReportPenumpangDetail',
        entityId: detailId,
        description: `Menghapus ${isBuktiCek ? 'bukti cek PDF' : 'dokumen'} "${detail.judul}" (${detail.fileName || '-'}) dari report ${detail.report.nomorReport}.`,
      },
      req
    );

    res.json({ message: isBuktiCek ? 'PDF bukti pengecekan berhasil dihapus.' : 'Dokumen SJ berhasil dihapus.' });
  })
);

router.delete(
  '/:id',
  requirePermission('report.delete'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.reportPenumpang.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Report penumpang tidak ditemukan.', 404);

    await prisma.reportPenumpang.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'DELETE_REPORT',
        module: 'report_penumpang',
        entityType: 'ReportPenumpang',
        entityId: existing.nomorReport,
        description: `Menghapus report penumpang ${existing.nomorReport}.`,
      },
      req
    );

    res.json({ message: 'Report penumpang berhasil dihapus.' });
  })
);

export default router;
