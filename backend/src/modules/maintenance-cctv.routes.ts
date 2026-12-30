import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { Prisma, StatusMaintenance } from '@prisma/client';
import { prisma, runTx } from '../config/prisma';
import { storage, isAllowedImage, validateMagicBytes, sanitizeFileName } from '../config/storage';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { buildPaginatedResponse, parsePagination, parseDateOnly } from '../utils/pagination';
import { generateDocCode } from '../utils/codeGenerator';
import { logActivity } from '../utils/audit';
import { createNotification } from '../utils/notification';

const router = Router();
router.use(requireAuth);

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const createSchema = z.object({
  armadaId: z.coerce.number().int().positive('Armada wajib dipilih'),
  jenisMasalah: z.string().min(2, 'Jenis masalah wajib dipilih').max(120),
  tanggalLaporan: z.string().min(8, 'Tanggal laporan wajib diisi'),
  teknisiPic: z.string().min(2, 'Teknisi/PIC wajib diisi').max(120),
  tanggalVisit: z.string().optional().nullable(),
  keterangan: z.string().min(3, 'Keterangan wajib diisi'),
  catatanTeknisi: z.string().optional().nullable(),
  status: z
    .enum(['PENDING', 'PROSES', 'MENUNGGU_SPAREPART', 'MENUNGGU_JADWAL_VISIT', 'COMPLETE'])
    .default('PENDING'),
});

const completeSchema = z.object({
  verifikatorNama: z.string().min(2, 'Nama verifikator wajib diisi').max(120),
  catatanVerifikasi: z.string().min(3, 'Catatan hasil pemeriksaan wajib diisi'),
  confirmedNormal: z.literal(true, {
    errorMap: () => ({ message: 'Wajib mengonfirmasi bahwa CCTV sudah diperiksa dan normal.' }),
  }),
  tanggalSelesai: z.string().optional(),
});

router.get(
  '/',
  requirePermission('maintenance.view'),
  asyncHandler(async (req, res) => {
    const jenisTrayek = req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
    const status = req.query.status as StatusMaintenance | undefined;
    const archived = req.query.archived === 'true';
    const search = (req.query.search as string | undefined)?.trim();
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, 15, 100);

    const where: Prisma.MaintenanceCctvWhereInput = {
      deletedAt: null,
      isArchived: archived,
      ...(jenisTrayek ? { jenisTrayek } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { nomorLaporan: { contains: search } },
              { jenisMasalah: { contains: search } },
              { teknisiPic: { contains: search } },
              { armada: { platNomor: { contains: search } } },
              { armada: { namaArmada: { contains: search } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.maintenanceCctv.findMany({
        where,
        include: {
          armada: {
            include: {
              trayek: true,
              armadaKelas: { include: { katalogKelas: true } },
            },
          },
          histories: { orderBy: { createdAt: 'desc' }, take: 5 },
        },
        orderBy: [{ tanggalLaporan: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.maintenanceCctv.count({ where }),
    ]);

    const data = rows.map((m) => ({
      ...m,
      kelas: m.jenisTrayek === 'AKAP' ? m.armada.armadaKelas?.katalogKelas ?? null : null,
    }));

    res.json(buildPaginatedResponse(data, total, page, limit));
  })
);

router.get(
  '/:id',
  requirePermission('maintenance.view'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = await prisma.maintenanceCctv.findFirst({
      where: { id, deletedAt: null },
      include: {
        armada: { include: { trayek: true, armadaKelas: { include: { katalogKelas: true } } } },
        histories: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!data) throw new AppError('Laporan maintenance tidak ditemukan.', 404);
    res.json({
      data: {
        ...data,
        kelas: data.jenisTrayek === 'AKAP' ? data.armada.armadaKelas?.katalogKelas ?? null : null,
      },
    });
  })
);

router.post(
  '/',
  requirePermission('maintenance.create'),
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof createSchema>;
    const armada = await prisma.armada.findFirst({ where: { id: payload.armadaId, deletedAt: null } });
    if (!armada) throw new AppError('Armada tidak ditemukan.', 400);

    const tglLaporan = parseDateOnly(payload.tanggalLaporan);
    if (!tglLaporan) throw new AppError('Format tanggal laporan tidak valid.', 400);
    const tglVisit = payload.tanggalVisit ? parseDateOnly(payload.tanggalVisit) : null;

    const nomorLaporan = generateDocCode(armada.jenisTrayek === 'AKAP' ? 'MTC-AKAP' : 'MTC-AKDP', tglLaporan);

    const created = await prisma.maintenanceCctv.create({
      data: {
        nomorLaporan,
        armadaId: armada.id,
        jenisTrayek: armada.jenisTrayek,
        jenisMasalah: payload.jenisMasalah,
        tanggalLaporan: tglLaporan,
        teknisiPic: payload.teknisiPic,
        tanggalVisit: tglVisit,
        keterangan: payload.keterangan,
        catatanTeknisi: payload.catatanTeknisi ?? null,
        status: payload.status === 'COMPLETE' ? 'PROSES' : payload.status,
        createdById: req.user!.id,
        histories: {
          create: {
            action: 'CREATED',
            statusSesudah: payload.status === 'COMPLETE' ? 'PROSES' : payload.status,
            catatan: payload.keterangan,
            createdByNama: req.user!.fullName,
          },
        },
      },
      include: { armada: { include: { trayek: true } } },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_MAINTENANCE',
        module: 'maintenance_cctv',
        entityType: 'MaintenanceCctv',
        entityId: created.nomorLaporan,
        description: `Laporan kerusakan CCTV baru ${created.nomorLaporan} (${armada.platNomor} - ${payload.jenisMasalah}).`,
      },
      req
    );

    await createNotification({
      type: 'WARNING',
      module: 'maintenance_cctv',
      title: `Maintenance Baru: ${payload.jenisMasalah}`,
      message: `Armada ${armada.platNomor} (${created.nomorLaporan}) dilaporkan mengalami kendala CCTV.`,
      linkPath: `/maintenance-cctv?tab=${armada.jenisTrayek}`,
    });

    res.status(201).json({ data: created });
  })
);

router.put(
  '/:id',
  requirePermission('maintenance.update'),
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof createSchema>;

    const existing = await prisma.maintenanceCctv.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Laporan maintenance tidak ditemukan.', 404);

    if (payload.status === 'COMPLETE' && existing.status !== 'COMPLETE') {
      throw new AppError('Untuk menyelesaikan maintenance, gunakan endpoint verifikasi penyelesaian (/complete).', 400);
    }

    const tglLaporan = parseDateOnly(payload.tanggalLaporan) || existing.tanggalLaporan;
    const tglVisit = payload.tanggalVisit ? parseDateOnly(payload.tanggalVisit) : null;

    const updated = await runTx(async (tx) => {
      await tx.maintenanceHistory.create({
        data: {
          maintenanceId: id,
          action: 'UPDATED',
          statusSebelum: existing.status,
          statusSesudah: payload.status,
          catatan: payload.catatanTeknisi || payload.keterangan,
          createdByNama: req.user!.fullName,
        },
      });
      return tx.maintenanceCctv.update({
        where: { id },
        data: {
          jenisMasalah: payload.jenisMasalah,
          tanggalLaporan: tglLaporan,
          teknisiPic: payload.teknisiPic,
          tanggalVisit: tglVisit,
          keterangan: payload.keterangan,
          catatanTeknisi: payload.catatanTeknisi ?? null,
          status: payload.status,
        },
        include: { armada: { include: { trayek: true } } },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_MAINTENANCE',
        module: 'maintenance_cctv',
        entityType: 'MaintenanceCctv',
        entityId: updated.nomorLaporan,
        description: `Memperbarui maintenance ${updated.nomorLaporan} (status: ${updated.status}).`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.post(
  '/:id/complete',
  requirePermission('maintenance.update'),
  validateBody(completeSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof completeSchema>;

    const existing = await prisma.maintenanceCctv.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Laporan maintenance tidak ditemukan.', 404);

    const tglSelesai = payload.tanggalSelesai ? parseDateOnly(payload.tanggalSelesai) || new Date() : new Date();

    const updated = await runTx(async (tx) => {
      await tx.maintenanceHistory.create({
        data: {
          maintenanceId: id,
          action: 'COMPLETED_VERIFIED',
          statusSebelum: existing.status,
          statusSesudah: 'COMPLETE',
          catatan: `Diverifikasi normal oleh ${payload.verifikatorNama}. ${payload.catatanVerifikasi}`,
          createdByNama: req.user!.fullName,
        },
      });
      return tx.maintenanceCctv.update({
        where: { id },
        data: {
          status: 'COMPLETE',
          tanggalSelesai: tglSelesai,
          verifikatorNama: payload.verifikatorNama,
          catatanVerifikasi: payload.catatanVerifikasi,
        },
        include: { armada: true },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'COMPLETE_MAINTENANCE',
        module: 'maintenance_cctv',
        entityType: 'MaintenanceCctv',
        entityId: updated.nomorLaporan,
        description: `Maintenance ${updated.nomorLaporan} selesai dan diverifikasi normal oleh ${payload.verifikatorNama}.`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.post(
  '/:id/archive',
  requirePermission('maintenance.archive'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.maintenanceCctv.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Laporan maintenance tidak ditemukan.', 404);
    if (existing.status !== 'COMPLETE') {
      throw new AppError('Hanya laporan berstatus Complete dan sudah diverifikasi yang dapat diarsipkan.', 400);
    }

    const updated = await runTx(async (tx) => {
      await tx.maintenanceHistory.create({
        data: {
          maintenanceId: id,
          action: 'ARCHIVED',
          statusSebelum: 'COMPLETE',
          statusSesudah: 'COMPLETE',
          catatan: 'Laporan dipindahkan ke Riwayat Maintenance (Arsip).',
          createdByNama: req.user!.fullName,
        },
      });
      return tx.maintenanceCctv.update({
        where: { id },
        data: { isArchived: true, archivedAt: new Date() },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'ARCHIVE_MAINTENANCE',
        module: 'maintenance_cctv',
        entityType: 'MaintenanceCctv',
        entityId: existing.nomorLaporan,
        description: `Mengarsipkan laporan maintenance ${existing.nomorLaporan}.`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.post(
  '/:id/photos',
  requirePermission('maintenance.update'),
  photoUpload.single('file'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const tipe = String(req.body.tipe || 'kondisi'); // kondisi | perbaikan
    if (!req.file) throw new AppError('File foto wajib dipilih.', 400);
    if (!isAllowedImage(req.file.mimetype, req.file.originalname) || !validateMagicBytes(req.file.buffer, 'IMAGE')) {
      throw new AppError('File harus berupa gambar valid (JPG, PNG, atau WebP).', 400);
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    const saved = await storage.saveBuffer(req.file.buffer, 'maintenance', ext);
    const safeName = sanitizeFileName(req.file.originalname);

    const updated = await prisma.maintenanceCctv.update({
      where: { id },
      data:
        tipe === 'perbaikan'
          ? { fotoPerbaikanName: safeName, fotoPerbaikanPath: saved.storageKey }
          : { fotoKondisiName: safeName, fotoKondisiPath: saved.storageKey },
    });

    res.json({ data: updated });
  })
);

router.get(
  '/:id/photos/:tipe',
  requirePermission('maintenance.view'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const tipe = req.params.tipe;
    const item = await prisma.maintenanceCctv.findFirst({ where: { id, deletedAt: null } });
    if (!item) throw new AppError('Data tidak ditemukan.', 404);
    const key = tipe === 'perbaikan' ? item.fotoPerbaikanPath : item.fotoKondisiPath;
    if (!key || !(await storage.exists(key))) throw new AppError('Foto tidak tersedia.', 404);

    const ext = path.extname(key).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    const streamRes = await storage.getReadStream(key);
    streamRes.stream.pipe(res);
  })
);

router.delete(
  '/:id',
  requirePermission('maintenance.delete'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.maintenanceCctv.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Laporan maintenance tidak ditemukan.', 404);
    await prisma.maintenanceCctv.update({ where: { id }, data: { deletedAt: new Date() } });
    res.json({ message: 'Laporan maintenance berhasil dihapus.' });
  })
);

export default router;
