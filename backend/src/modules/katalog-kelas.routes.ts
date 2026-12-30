import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { logActivity } from '../utils/audit';

const router = Router();
router.use(requireAuth);

const katalogSchema = z.object({
  kodeSeri: z.string().min(1).max(30),
  namaSeri: z.string().min(1).max(80),
  kategoriKelas: z.string().min(1).max(80),
  jumlahSeat: z.coerce.number().int().min(1).max(100),
  konfigurasiSeat: z.string().min(1).max(30),
  fasilitas: z.array(z.string().min(1)).default([]),
  deskripsi: z.string().optional().nullable(),
  warnaBadge: z.string().max(20).default('#9A6B3F'),
  isActive: z.boolean().default(true),
});

router.get(
  '/',
  requirePermission('katalog_kelas.view'),
  asyncHandler(async (req, res) => {
    const activeOnly = req.query.activeOnly === 'true';
    const data = await prisma.katalogKelas.findMany({
      where: {
        deletedAt: null,
        ...(activeOnly ? { isActive: true } : {}),
      },
      include: {
        _count: { select: { armadaKelas: true } },
      },
      orderBy: { kodeSeri: 'asc' },
    });
    res.json({ data });
  })
);

router.get(
  '/:id',
  requirePermission('katalog_kelas.view'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = await prisma.katalogKelas.findFirst({
      where: { id, deletedAt: null },
      include: {
        armadaKelas: {
          include: {
            armada: {
              select: { id: true, platNomor: true, namaArmada: true, status: true },
            },
          },
        },
      },
    });
    if (!data) throw new AppError('Katalog kelas tidak ditemukan.', 404);
    res.json({ data });
  })
);

router.post(
  '/',
  requirePermission('katalog_kelas.manage'),
  validateBody(katalogSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof katalogSchema>;
    const created = await prisma.katalogKelas.create({
      data: {
        ...payload,
        kodeSeri: payload.kodeSeri.toUpperCase().trim(),
        namaSeri: payload.namaSeri.trim(),
      },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_KATALOG_KELAS',
        module: 'katalog_kelas',
        entityType: 'KatalogKelas',
        entityId: created.id,
        description: `Menambahkan katalog kelas AKAP ${created.kodeSeri} (${created.kategoriKelas}).`,
      },
      req
    );

    res.status(201).json({ data: created });
  })
);

router.put(
  '/:id',
  requirePermission('katalog_kelas.manage'),
  validateBody(katalogSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof katalogSchema>;

    const exists = await prisma.katalogKelas.findFirst({ where: { id, deletedAt: null } });
    if (!exists) throw new AppError('Katalog kelas tidak ditemukan.', 404);

    const updated = await prisma.katalogKelas.update({
      where: { id },
      data: {
        ...payload,
        kodeSeri: payload.kodeSeri.toUpperCase().trim(),
        namaSeri: payload.namaSeri.trim(),
      },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_KATALOG_KELAS',
        module: 'katalog_kelas',
        entityType: 'KatalogKelas',
        entityId: updated.id,
        description: `Memperbarui katalog kelas AKAP ${updated.kodeSeri}.`,
      },
      req
    );

    res.json({ data: updated });
  })
);

router.delete(
  '/:id',
  requirePermission('katalog_kelas.manage'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const usedCount = await prisma.armadaKelas.count({ where: { katalogKelasId: id } });
    if (usedCount > 0) {
      throw new AppError(`Kelas ini masih digunakan oleh ${usedCount} armada AKAP. Pindahkan armada terlebih dahulu.`, 400);
    }

    await prisma.katalogKelas.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'DELETE_KATALOG_KELAS',
        module: 'katalog_kelas',
        entityType: 'KatalogKelas',
        entityId: id,
        description: `Menghapus katalog kelas AKAP ID #${id}.`,
      },
      req
    );

    res.json({ message: 'Katalog kelas berhasil dihapus.' });
  })
);

export default router;
