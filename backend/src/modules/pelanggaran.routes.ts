import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import path from 'path';
import { z } from 'zod';
import { Prisma, StatusPelanggaran } from '@prisma/client';
import { prisma, runTx } from '../config/prisma';
import { storage, sanitizeFileName } from '../config/storage';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { buildPaginatedResponse, parsePagination, parseDateOnly, formatDateOnly } from '../utils/pagination';
import { generateDocCode } from '../utils/codeGenerator';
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

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const pelanggaranSchema = z.object({
  armadaId: z.coerce.number().int().positive('Armada wajib dipilih'),
  namaSopir: z.string().min(2).max(120),
  namaCrew: z.string().max(120).optional().nullable(),
  tanggalKejadian: z.string().min(8),
  jamKeberangkatan: z.string().max(10).optional().nullable(),
  picMonitoringNama: z.string().max(120).optional(),
  jenisPelanggaran: z.string().min(2).max(120),
  jumlahPenumpangTerkait: z.coerce.number().int().min(0).default(0),
  lokasiKejadian: z.string().max(150).optional().nullable(),
  selisihPenumpang: z.coerce.number().int().default(0),
  findingReport: z.string().min(5, 'Finding report wajib diisi'),
  actionPlan: z.string().min(5, 'Action plan wajib diisi'),
  result: z.string().max(100).optional().nullable(),
  resultDetail: z.string().optional().nullable(),
  status: z
    .enum(['BELUM_SELESAI', 'PROSES', 'MENUNGGU_KLARIFIKASI', 'MENUNGGU_KEPUTUSAN', 'SELESAI'])
    .default('BELUM_SELESAI'),
});

const timelineSchema = z.object({
  status: z
    .enum(['BELUM_SELESAI', 'PROSES', 'MENUNGGU_KLARIFIKASI', 'MENUNGGU_KEPUTUSAN', 'SELESAI'])
    .optional(),
  result: z.string().max(100).optional().nullable(),
  catatan: z.string().min(2, 'Catatan tindak lanjut wajib diisi'),
});

router.get(
  '/',
  requirePermission('pelanggaran.view'),
  asyncHandler(async (req, res) => {
    const jenisTrayek = req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
    const status = req.query.status as StatusPelanggaran | undefined;
    const jenisPelanggaran = req.query.jenisPelanggaran as string | undefined;
    const search = (req.query.search as string | undefined)?.trim();
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, 15, 200);

    const where: Prisma.PelanggaranWhereInput = {
      deletedAt: null,
      ...(jenisTrayek ? { jenisTrayek } : {}),
      ...(status ? { status } : {}),
      ...(jenisPelanggaran ? { jenisPelanggaran } : {}),
      ...(search
        ? {
            OR: [
              { nomorLaporan: { contains: search } },
              { namaSopir: { contains: search } },
              { jenisPelanggaran: { contains: search } },
              { armada: { platNomor: { contains: search } } },
              { armada: { namaArmada: { contains: search } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.pelanggaran.findMany({
        where,
        include: {
          armada: { select: { id: true, platNomor: true, namaArmada: true, jenisTrayek: true } },
          trayek: { select: { id: true, kodeTrayek: true, namaTrayek: true } },
          katalogKelas: { select: { id: true, kodeSeri: true, namaSeri: true, warnaBadge: true } },
          reportPenumpang: { select: { id: true, nomorReport: true, selisihCctvManifest: true } },
          _count: { select: { buktiLinks: true, histories: true } },
        },
        orderBy: [{ tanggalKejadian: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.pelanggaran.count({ where }),
    ]);

    res.json(buildPaginatedResponse(rows, total, page, limit));
  })
);

router.get(
  '/export',
  requirePermission('pelanggaran.view'),
  asyncHandler(async (req, res) => {
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const jenisTrayek = req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
    const rows = await prisma.pelanggaran.findMany({
      where: { deletedAt: null, ...(jenisTrayek ? { jenisTrayek } : {}) },
      include: { armada: true, trayek: true, katalogKelas: true },
      orderBy: { tanggalKejadian: 'desc' },
    });

    if (format === 'pdf') {
      const ctx = await createTamPdf(res, {
        filename: `rekap-pelanggaran-${(jenisTrayek || 'semua').toLowerCase()}.pdf`,
        layout: 'landscape',
        margin: 26,
      });
      const y = drawTamLetterhead(ctx, {
        title: `REKAP PELANGGARAN OPERASIONAL (${jenisTrayek || 'AKDP & AKAP'})`,
        subtitle: `TOTAL KASUS: ${rows.length} LAPORAN`,
        startY: 22,
      });

      const tableRows: PdfCellInput[][] = rows.map((r, idx) => {
        const isDone = r.status === 'SELESAI';
        const isOpen = r.status === 'BELUM_SELESAI';
        return [
          String(idx + 1),
          { text: r.nomorLaporan, bold: true },
          formatDateOnly(r.tanggalKejadian),
          { text: r.armada.platNomor, bold: true },
          r.trayek.kodeTrayek,
          r.namaSopir,
          r.jenisPelanggaran,
          r.result || '-',
          {
            text: r.status.replace(/_/g, ' '),
            bold: true,
            fillColor: isDone ? '#DCFCE7' : isOpen ? '#FEE2E2' : '#FEF3C7',
            textColor: isDone ? '#166534' : isOpen ? '#991B1B' : '#92400E',
          },
          {
            text: r.selisihPenumpang > 0 ? `+${r.selisihPenumpang}` : String(r.selisihPenumpang),
            bold: r.selisihPenumpang > 0,
            textColor: r.selisihPenumpang > 0 ? '#991B1B' : '#1C1917',
          },
        ];
      });

      drawBorderedTable(ctx, {
        y,
        columns: [
          { label: 'No', w: 22, align: 'center' },
          { label: 'No. Laporan', w: 94, align: 'left' },
          { label: 'Tanggal', w: 56, align: 'center' },
          { label: 'Plat Nomor', w: 68, align: 'center' },
          { label: 'Rute', w: 72, align: 'center' },
          { label: 'Sopir', w: 78, align: 'left' },
          { label: 'Jenis Pelanggaran', w: 152, align: 'left' },
          { label: 'Result', w: 100, align: 'left' },
          { label: 'Status', w: 98, align: 'center' },
          { label: 'Selisih', w: 46, align: 'center' },
        ],
        rows: tableRows,
        rowH: 17,
        headerH: 19,
        fontSize: 6.7,
        headerFontSize: 6.9,
      });

      await finalizeTamPdf(ctx);
      return;
    }

    const headers = [
      'No', 'No. Laporan', 'Jenis Trayek', 'Tanggal', 'Jam', 'Plat Nomor', 'Nama Armada',
      'Seri', 'Rute', 'Sopir', 'Crew', 'PIC', 'Jenis Pelanggaran', 'Jml Penumpang Terkait',
      'Lokasi', 'Finding Report', 'Action Plan', 'Result', 'Status',
    ];
    const aoa: (string | number)[][] = [
      ['PT. TUNAS ANTARNUSA MUDA (PO TAM)'],
      [`REKAP PELANGGARAN OPERASIONAL — ${jenisTrayek || 'AKDP & AKAP'}`],
      [],
      headers,
      ...rows.map((r, i) => [
        i + 1,
        r.nomorLaporan,
        r.jenisTrayek,
        formatDateOnly(r.tanggalKejadian),
        r.jamKeberangkatan ?? '',
        r.armada.platNomor,
        r.armada.namaArmada,
        r.jenisTrayek === 'AKAP' ? r.katalogKelas?.kodeSeri ?? '' : '-',
        r.trayek.kodeTrayek,
        r.namaSopir,
        r.namaCrew ?? '',
        r.picMonitoringNama,
        r.jenisPelanggaran,
        r.jumlahPenumpangTerkait,
        r.lokasiKejadian ?? '',
        r.findingReport,
        r.actionPlan,
        r.result ?? '',
        r.status.replace(/_/g, ' '),
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
    ];
    ws['!cols'] = [
      { wch: 5 }, { wch: 18 }, { wch: 10 }, { wch: 12 }, { wch: 8 }, { wch: 14 }, { wch: 22 }, { wch: 9 },
      { wch: 15 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 22 }, { wch: 10 }, { wch: 20 }, { wch: 30 },
      { wch: 30 }, { wch: 16 }, { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Pelanggaran');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="rekap-pelanggaran-${jenisTrayek || 'semua'}.xlsx"`);
    res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  })
);

router.get(
  '/:id',
  requirePermission('pelanggaran.view'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = await prisma.pelanggaran.findFirst({
      where: { id, deletedAt: null },
      include: {
        armada: true,
        trayek: true,
        katalogKelas: true,
        reportPenumpang: { include: { titiks: { orderBy: { urutan: 'asc' } } } },
        histories: { orderBy: { createdAt: 'desc' } },
        buktiLinks: {
          include: {
            buktiCctv: {
              include: {
                files: true,
                shareTokens: { orderBy: { createdAt: 'desc' }, take: 3 },
              },
            },
          },
        },
      },
    });
    if (!data) throw new AppError('Data pelanggaran tidak ditemukan.', 404);
    res.json({ data });
  })
);

router.post(
  '/',
  requirePermission('pelanggaran.create'),
  validateBody(pelanggaranSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof pelanggaranSchema>;
    const armada = await prisma.armada.findFirst({
      where: { id: payload.armadaId, deletedAt: null },
      include: { armadaKelas: true },
    });
    if (!armada) throw new AppError('Armada tidak ditemukan.', 400);

    const tgl = parseDateOnly(payload.tanggalKejadian);
    if (!tgl) throw new AppError('Format tanggal kejadian tidak valid.', 400);

    const nomorLaporan = generateDocCode(armada.jenisTrayek === 'AKAP' ? 'PLG-AKAP' : 'PLG-AKDP', tgl);

    const created = await prisma.pelanggaran.create({
      data: {
        nomorLaporan,
        jenisTrayek: armada.jenisTrayek,
        armadaId: armada.id,
        trayekId: armada.trayekId,
        katalogKelasId: armada.jenisTrayek === 'AKAP' ? armada.armadaKelas?.katalogKelasId ?? null : null,
        namaSopir: payload.namaSopir.trim(),
        namaCrew: payload.namaCrew?.trim() || null,
        tanggalKejadian: tgl,
        jamKeberangkatan: payload.jamKeberangkatan ?? null,
        picMonitoringId: req.user!.id,
        picMonitoringNama: payload.picMonitoringNama?.trim() || req.user!.fullName,
        jenisPelanggaran: payload.jenisPelanggaran,
        jumlahPenumpangTerkait: payload.jumlahPenumpangTerkait,
        lokasiKejadian: payload.lokasiKejadian ?? null,
        selisihPenumpang: payload.selisihPenumpang,
        findingReport: payload.findingReport,
        actionPlan: payload.actionPlan,
        result: payload.result ?? null,
        resultDetail: payload.resultDetail ?? null,
        status: payload.status,
        createdById: req.user!.id,
        histories: {
          create: {
            action: 'CREATED',
            statusSesudah: payload.status,
            catatan: `Laporan pelanggaran dibuat manual. ${payload.findingReport}`,
            createdByNama: req.user!.fullName,
          },
        },
      },
      include: { armada: true, trayek: true, katalogKelas: true },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_PELANGGARAN',
        module: 'pelanggaran',
        entityType: 'Pelanggaran',
        entityId: created.nomorLaporan,
        description: `Menambahkan laporan pelanggaran ${created.nomorLaporan} (${armada.platNomor} - ${payload.jenisPelanggaran}).`,
      },
      req
    );

    await createNotification({
      type: 'DANGER',
      module: 'pelanggaran',
      title: `Pelanggaran Baru: ${payload.jenisPelanggaran}`,
      message: `${armada.platNomor} (${created.nomorLaporan}) memerlukan tindak lanjut.`,
      linkPath: `/pelanggaran?tab=${armada.jenisTrayek}&highlight=${created.id}`,
    });

    res.status(201).json({ data: created });
  })
);

router.put(
  '/:id',
  requirePermission('pelanggaran.update'),
  validateBody(pelanggaranSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof pelanggaranSchema>;
    const existing = await prisma.pelanggaran.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Data pelanggaran tidak ditemukan.', 404);

    const tgl = parseDateOnly(payload.tanggalKejadian) || existing.tanggalKejadian;

    const updated = await runTx(async (tx) => {
      await tx.pelanggaranHistory.create({
        data: {
          pelanggaranId: id,
          action: 'UPDATED',
          statusSebelum: existing.status,
          statusSesudah: payload.status,
          catatan: `Data pelanggaran diperbarui. Result: ${payload.result || '-'}.`,
          createdByNama: req.user!.fullName,
        },
      });
      return tx.pelanggaran.update({
        where: { id },
        data: {
          namaSopir: payload.namaSopir.trim(),
          namaCrew: payload.namaCrew?.trim() || null,
          tanggalKejadian: tgl,
          jamKeberangkatan: payload.jamKeberangkatan ?? null,
          picMonitoringNama: payload.picMonitoringNama?.trim() || existing.picMonitoringNama,
          jenisPelanggaran: payload.jenisPelanggaran,
          jumlahPenumpangTerkait: payload.jumlahPenumpangTerkait,
          lokasiKejadian: payload.lokasiKejadian ?? null,
          selisihPenumpang: payload.selisihPenumpang,
          findingReport: payload.findingReport,
          actionPlan: payload.actionPlan,
          result: payload.result ?? null,
          resultDetail: payload.resultDetail ?? null,
          status: payload.status,
        },
        include: { armada: true, trayek: true, katalogKelas: true },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_PELANGGARAN',
        module: 'pelanggaran',
        entityType: 'Pelanggaran',
        entityId: updated.nomorLaporan,
        description: `Memperbarui pelanggaran ${updated.nomorLaporan} (status: ${updated.status}).`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.post(
  '/:id/timeline',
  requirePermission('pelanggaran.update'),
  docUpload.single('file'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const parsed = timelineSchema.parse(req.body);

    const existing = await prisma.pelanggaran.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Data pelanggaran tidak ditemukan.', 404);

    let fileInfo: { fileName?: string; storageKey?: string; mimeType?: string } = {};
    if (req.file) {
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (!['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        throw new AppError('Dokumen timeline hanya mendukung PDF/JPG/PNG/WebP.', 400);
      }
      const saved = await storage.saveBuffer(req.file.buffer, 'attachments', ext);
      fileInfo = {
        fileName: sanitizeFileName(req.file.originalname),
        storageKey: saved.storageKey,
        mimeType: req.file.mimetype,
      };
    }

    const nextStatus = parsed.status || existing.status;

    const history = await runTx(async (tx) => {
      if (parsed.status || parsed.result !== undefined) {
        await tx.pelanggaran.update({
          where: { id },
          data: {
            status: nextStatus,
            ...(parsed.result !== undefined ? { result: parsed.result } : {}),
          },
        });
      }
      return tx.pelanggaranHistory.create({
        data: {
          pelanggaranId: id,
          action: parsed.status && parsed.status !== existing.status ? 'STATUS_UPDATED' : 'NOTE_ADDED',
          statusSebelum: existing.status,
          statusSesudah: nextStatus,
          catatan: parsed.catatan,
          fileName: fileInfo.fileName ?? null,
          storageKey: fileInfo.storageKey ?? null,
          mimeType: fileInfo.mimeType ?? null,
          createdByNama: req.user!.fullName,
        },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_PELANGGARAN_TIMELINE',
        module: 'pelanggaran',
        entityType: 'Pelanggaran',
        entityId: existing.nomorLaporan,
        description: `Menambahkan catatan tindak lanjut pada ${existing.nomorLaporan} (status: ${nextStatus}).`,
      },
      req
    );

    res.status(201).json({ data: history });
  })
);

router.get(
  '/timeline/:historyId/download',
  requirePermission('pelanggaran.view'),
  asyncHandler(async (req, res) => {
    const historyId = Number(req.params.historyId);
    const h = await prisma.pelanggaranHistory.findUnique({ where: { id: historyId } });
    if (!h || !h.storageKey) throw new AppError('Dokumen tidak ditemukan.', 404);
    res.setHeader('Content-Type', h.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFileName(h.fileName || 'dokumen')}"`);
    const streamRes = await storage.getReadStream(h.storageKey);
    streamRes.stream.pipe(res);
  })
);

router.delete(
  '/:id',
  requirePermission('pelanggaran.delete'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.pelanggaran.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Data pelanggaran tidak ditemukan.', 404);
    await prisma.pelanggaran.update({ where: { id }, data: { deletedAt: new Date() } });
    res.json({ message: 'Data pelanggaran berhasil dihapus.' });
  })
);

export default router;
