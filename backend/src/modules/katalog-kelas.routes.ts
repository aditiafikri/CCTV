import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { logActivity } from '../utils/audit';

const router = Router();
router.use(requireAuth);

const akapConfigSchema = z
  .object({
    kotaA: z.string().max(40).optional().default(''),
    kotaB: z.string().max(40).optional().default(''),
    jamBerangkat: z.string().max(40).optional().default('06.00'),
    jamPulang: z.string().max(40).optional().default('06.00'),
    checkpoints: z.array(z.string().trim().min(1).max(20)).length(6).optional(),
    gabungKeSeri: z.string().max(30).optional().nullable(),
  })
  .optional()
  .nullable();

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
  akapConfig: akapConfigSchema,
});

function akapConfigKey(kodeSeri: string): string {
  return `akap_seri_config_${kodeSeri.toUpperCase().replace(/\s+/g, '_').trim()}`;
}

function hasMeaningfulAkapConfig(cfg: z.infer<typeof akapConfigSchema>): boolean {
  if (!cfg) return false;
  return Boolean(
    (cfg.kotaA && cfg.kotaA.trim()) ||
      (cfg.kotaB && cfg.kotaB.trim()) ||
      (cfg.checkpoints && cfg.checkpoints.length === 6) ||
      (cfg.gabungKeSeri && cfg.gabungKeSeri.trim())
  );
}

router.get(
  '/',
  requirePermission('katalog_kelas.view'),
  asyncHandler(async (req, res) => {
    const activeOnly = req.query.activeOnly === 'true';
    const [rows, cfgRows] = await Promise.all([
      prisma.katalogKelas.findMany({
        where: {
          deletedAt: null,
          ...(activeOnly ? { isActive: true } : {}),
        },
        include: {
          _count: { select: { armadaKelas: true } },
        },
        orderBy: { kodeSeri: 'asc' },
      }),
      prisma.systemSetting.findMany({
        where: { category: 'akap_seri_config' },
      }),
    ]);

    const cfgMap = new Map<string, unknown>(cfgRows.map((c) => [c.key, c.value]));
    const data = rows.map((r) => ({
      ...r,
      akapConfig: (cfgMap.get(akapConfigKey(r.kodeSeri)) as z.infer<typeof akapConfigSchema>) ?? null,
    }));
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
    const { akapConfig, ...katalogPayload } = req.body as z.infer<typeof katalogSchema>;
    const normalizedCode = katalogPayload.kodeSeri.toUpperCase().trim();
    const created = await prisma.katalogKelas.create({
      data: {
        ...katalogPayload,
        kodeSeri: normalizedCode,
        namaSeri: katalogPayload.namaSeri.trim(),
      },
    });

    let savedAkapConfig: z.infer<typeof akapConfigSchema> = null;
    if (hasMeaningfulAkapConfig(akapConfig)) {
      savedAkapConfig = akapConfig;
      await prisma.systemSetting.upsert({
        where: { key: akapConfigKey(normalizedCode) },
        update: {
          value: akapConfig as unknown as Prisma.InputJsonValue,
          description: `Konfigurasi rute & titik CCTV AKAP untuk ${normalizedCode}`,
          updatedBy: req.user!.fullName,
        },
        create: {
          key: akapConfigKey(normalizedCode),
          category: 'akap_seri_config',
          description: `Konfigurasi rute & titik CCTV AKAP untuk ${normalizedCode}`,
          value: akapConfig as unknown as Prisma.InputJsonValue,
          updatedBy: req.user!.fullName,
        },
      });
    }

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

    res.status(201).json({ data: { ...created, akapConfig: savedAkapConfig } });
  })
);

router.put(
  '/:id',
  requirePermission('katalog_kelas.manage'),
  validateBody(katalogSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { akapConfig, ...katalogPayload } = req.body as z.infer<typeof katalogSchema>;

    const exists = await prisma.katalogKelas.findFirst({ where: { id, deletedAt: null } });
    if (!exists) throw new AppError('Katalog kelas tidak ditemukan.', 404);

    const normalizedCode = katalogPayload.kodeSeri.toUpperCase().trim();
    const updated = await prisma.katalogKelas.update({
      where: { id },
      data: {
        ...katalogPayload,
        kodeSeri: normalizedCode,
        namaSeri: katalogPayload.namaSeri.trim(),
      },
    });

    const oldKey = akapConfigKey(exists.kodeSeri);
    const newKey = akapConfigKey(normalizedCode);
    if (oldKey !== newKey) {
      await prisma.systemSetting.deleteMany({ where: { key: oldKey } });
    }

    let savedAkapConfig: z.infer<typeof akapConfigSchema> = null;
    if (akapConfig !== undefined) {
      if (hasMeaningfulAkapConfig(akapConfig)) {
        savedAkapConfig = akapConfig;
        await prisma.systemSetting.upsert({
          where: { key: newKey },
          update: {
            value: akapConfig as unknown as Prisma.InputJsonValue,
            description: `Konfigurasi rute & titik CCTV AKAP untuk ${normalizedCode}`,
            updatedBy: req.user!.fullName,
          },
          create: {
            key: newKey,
            category: 'akap_seri_config',
            description: `Konfigurasi rute & titik CCTV AKAP untuk ${normalizedCode}`,
            value: akapConfig as unknown as Prisma.InputJsonValue,
            updatedBy: req.user!.fullName,
          },
        });
      } else {
        await prisma.systemSetting.deleteMany({ where: { key: newKey } });
      }
    } else {
      const existingCfg = await prisma.systemSetting.findUnique({ where: { key: newKey } });
      savedAkapConfig = (existingCfg?.value as z.infer<typeof akapConfigSchema>) ?? null;
    }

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

    res.json({ data: { ...updated, akapConfig: savedAkapConfig } });
  })
);

router.delete(
  '/:id',
  requirePermission('katalog_kelas.manage'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.katalogKelas.findFirst({ where: { id, deletedAt: null } });
    const usedCount = await prisma.armadaKelas.count({ where: { katalogKelasId: id } });
    if (usedCount > 0) {
      throw new AppError(`Kelas ini masih digunakan oleh ${usedCount} armada AKAP. Pindahkan armada terlebih dahulu.`, 400);
    }

    await prisma.katalogKelas.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    if (existing) {
      await prisma.systemSetting.deleteMany({ where: { key: akapConfigKey(existing.kodeSeri) } });
    }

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
