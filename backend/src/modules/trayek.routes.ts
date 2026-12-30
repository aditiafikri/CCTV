import { Router } from 'express';
import { z } from 'zod';
import { prisma, runTx } from '../config/prisma';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { logActivity } from '../utils/audit';

const router = Router();
router.use(requireAuth);

const titikSchema = z.object({
  urutan: z.coerce.number().int().min(1),
  kodeTitik: z.string().max(20).optional().nullable(),
  namaTitik: z.string().min(1).max(100),
  tipeTitik: z.enum(['KEBERANGKATAN', 'PERANTARA', 'TRANSIT', 'TUJUAN']).default('PERANTARA'),
  isCountedForOccupancy: z.boolean().default(true),
});

const trayekSchema = z.object({
  kodeTrayek: z.string().min(2).max(40),
  namaTrayek: z.string().min(2).max(150),
  jenisTrayek: z.enum(['AKDP', 'AKAP']),
  kotaAsal: z.string().min(2).max(100),
  kotaTujuan: z.string().min(2).max(100),
  jarakKm: z.coerce.number().int().positive().optional().nullable(),
  estimasiJam: z.coerce.number().positive().optional().nullable(),
  keterangan: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
  titikPemeriksaan: z.array(titikSchema).default([]),
});

router.get(
  '/',
  requirePermission('trayek.view'),
  asyncHandler(async (req, res) => {
    const jenisTrayek = req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
    const includeInactive = req.query.includeInactive === 'true';

    const data = await prisma.trayek.findMany({
      where: {
        deletedAt: null,
        ...(jenisTrayek ? { jenisTrayek } : {}),
        ...(!includeInactive ? { isActive: true } : {}),
      },
      include: {
        titikPemeriksaan: { orderBy: { urutan: 'asc' } },
        _count: { select: { armadas: { where: { deletedAt: null } } } },
      },
      orderBy: [{ jenisTrayek: 'asc' }, { kodeTrayek: 'asc' }],
    });

    res.json({ data });
  })
);

router.post(
  '/',
  requirePermission('trayek.manage'),
  validateBody(trayekSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof trayekSchema>;
    const created = await prisma.trayek.create({
      data: {
        kodeTrayek: payload.kodeTrayek.toUpperCase().trim(),
        namaTrayek: payload.namaTrayek.trim(),
        jenisTrayek: payload.jenisTrayek,
        kotaAsal: payload.kotaAsal.trim(),
        kotaTujuan: payload.kotaTujuan.trim(),
        jarakKm: payload.jarakKm ?? null,
        estimasiJam: payload.estimasiJam ?? null,
        keterangan: payload.keterangan ?? null,
        isActive: payload.isActive,
        titikPemeriksaan: {
          create: payload.titikPemeriksaan.map((t, i) => ({
            urutan: t.urutan || i + 1,
            kodeTitik: t.kodeTitik ?? null,
            namaTitik: t.namaTitik.trim(),
            tipeTitik: t.tipeTitik,
            isCountedForOccupancy: t.tipeTitik === 'TRANSIT' ? false : t.isCountedForOccupancy,
          })),
        },
      },
      include: { titikPemeriksaan: { orderBy: { urutan: 'asc' } } },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_TRAYEK',
        module: 'trayek',
        entityType: 'Trayek',
        entityId: created.id,
        description: `Menambahkan trayek ${created.kodeTrayek} (${created.jenisTrayek}).`,
      },
      req
    );

    res.status(201).json({ data: created });
  })
);

router.put(
  '/:id',
  requirePermission('trayek.manage'),
  validateBody(trayekSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof trayekSchema>;

    const exists = await prisma.trayek.findFirst({ where: { id, deletedAt: null } });
    if (!exists) throw new AppError('Trayek tidak ditemukan.', 404);

    const updated = await runTx(async (tx) => {
      await tx.titikPemeriksaan.deleteMany({ where: { trayekId: id } });
      return tx.trayek.update({
        where: { id },
        data: {
          kodeTrayek: payload.kodeTrayek.toUpperCase().trim(),
          namaTrayek: payload.namaTrayek.trim(),
          jenisTrayek: payload.jenisTrayek,
          kotaAsal: payload.kotaAsal.trim(),
          kotaTujuan: payload.kotaTujuan.trim(),
          jarakKm: payload.jarakKm ?? null,
          estimasiJam: payload.estimasiJam ?? null,
          keterangan: payload.keterangan ?? null,
          isActive: payload.isActive,
          titikPemeriksaan: {
            create: payload.titikPemeriksaan.map((t, i) => ({
              urutan: t.urutan || i + 1,
              kodeTitik: t.kodeTitik ?? null,
              namaTitik: t.namaTitik.trim(),
              tipeTitik: t.tipeTitik,
              isCountedForOccupancy: t.tipeTitik === 'TRANSIT' ? false : t.isCountedForOccupancy,
            })),
          },
        },
        include: { titikPemeriksaan: { orderBy: { urutan: 'asc' } } },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_TRAYEK',
        module: 'trayek',
        entityType: 'Trayek',
        entityId: updated.id,
        description: `Memperbarui trayek ${updated.kodeTrayek}.`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.delete(
  '/:id',
  requirePermission('trayek.manage'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await prisma.trayek.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    res.json({ message: 'Trayek berhasil dinonaktifkan.' });
  })
);

export default router;
