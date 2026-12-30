import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { prisma, runTx } from '../config/prisma';
import { Prisma } from '@prisma/client';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { buildPaginatedResponse, parsePagination } from '../utils/pagination';
import { generateDocCode } from '../utils/codeGenerator';
import { logActivity } from '../utils/audit';

const router = Router();
router.use(requireAuth);

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const armadaSchema = z.object({
  kodeArmada: z.string().max(40).optional(),
  platNomor: z.string().min(3, 'Plat nomor wajib diisi').max(30),
  namaArmada: z.string().min(2, 'Nama armada wajib diisi').max(120),
  namaSopir: z.string().max(120).optional().nullable(),
  jenisTrayek: z.enum(['AKDP', 'AKAP']),
  trayekId: z.coerce.number().int().positive().optional().nullable(),
  kapasitasKursi: z.coerce.number().int().min(1).max(100),
  tahunArmada: z.coerce.number().int().min(1990).max(2035).optional().nullable(),
  status: z.enum(['AKTIF', 'MAINTENANCE', 'NONAKTIF']).default('AKTIF'),
  keterangan: z.string().optional().nullable(),
  katalogKelasId: z.coerce.number().int().positive().optional().nullable(),
});

router.get(
  '/',
  requirePermission('armada.view'),
  asyncHandler(async (req, res) => {
    const jenisTrayek = req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
    const status = req.query.status as 'AKTIF' | 'MAINTENANCE' | 'NONAKTIF' | undefined;
    const trayekId = req.query.trayekId ? Number(req.query.trayekId) : undefined;
    const katalogKelasId = req.query.katalogKelasId ? Number(req.query.katalogKelasId) : undefined;
    const search = (req.query.search as string | undefined)?.trim();
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, req.query.all === 'true' ? 500 : 15, 500);

    const where: Prisma.ArmadaWhereInput = {
      deletedAt: null,
      ...(jenisTrayek ? { jenisTrayek } : {}),
      ...(status ? { status } : {}),
      ...(trayekId ? { trayekId } : {}),
      ...(katalogKelasId ? { armadaKelas: { katalogKelasId } } : {}),
      ...(search
        ? {
            OR: [
              { platNomor: { contains: search } },
              { namaArmada: { contains: search } },
              { kodeArmada: { contains: search } },
              { trayek: { namaTrayek: { contains: search } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.armada.findMany({
        where,
        include: {
          trayek: {
            include: { titikPemeriksaan: { orderBy: { urutan: 'asc' } } },
          },
          armadaKelas: { include: { katalogKelas: true } },
        },
        orderBy: [{ jenisTrayek: 'asc' }, { platNomor: 'asc' }],
        skip,
        take: limit,
      }),
      prisma.armada.count({ where }),
    ]);

    const data = rows.map((r) => ({
      ...r,
      kelas: r.jenisTrayek === 'AKAP' ? r.armadaKelas?.katalogKelas ?? null : null,
    }));

    res.json(buildPaginatedResponse(data, total, page, limit));
  })
);

router.get(
  '/export',
  requirePermission('armada.import_export'),
  asyncHandler(async (req, res) => {
    const jenisTrayek = req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
    const rows = await prisma.armada.findMany({
      where: { deletedAt: null, ...(jenisTrayek ? { jenisTrayek } : {}) },
      include: {
        trayek: true,
        armadaKelas: { include: { katalogKelas: true } },
      },
      orderBy: [{ jenisTrayek: 'asc' }, { platNomor: 'asc' }],
    });

    const sheetData = rows.map((a, idx) => {
      const base: Record<string, unknown> = {
        No: idx + 1,
        'ID Armada': a.kodeArmada,
        'Plat Nomor': a.platNomor,
        'Nama Armada': a.namaArmada,
        'Supir Batangan': a.namaSopir ?? '',
        'Jenis Trayek': a.jenisTrayek,
        'Kapasitas Kursi': a.kapasitasKursi,
        Status: a.status,
        Keterangan: a.keterangan ?? '',
      };
      if (a.jenisTrayek === 'AKAP' || !jenisTrayek) {
        base['Seri Armada'] = a.jenisTrayek === 'AKAP' ? a.armadaKelas?.katalogKelas?.kodeSeri ?? '' : '-';
        base['Kelas Armada'] = a.jenisTrayek === 'AKAP' ? a.armadaKelas?.katalogKelas?.kategoriKelas ?? '' : '-';
      }
      return base;
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, jenisTrayek ? `Armada ${jenisTrayek}` : 'Semua Armada');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="master-armada-${jenisTrayek || 'semua'}.xlsx"`
    );
    res.send(buf);
  })
);

router.post(
  '/import',
  requirePermission('armada.import_export'),
  excelUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError('File Excel (.xlsx/.xls/.csv) wajib diunggah.', 400);
    const defaultJenis = (req.body.jenisTrayek as 'AKDP' | 'AKAP' | undefined) || 'AKDP';

    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    if (!rows.length) throw new AppError('File Excel tidak memiliki baris data.', 400);

    const trayeks = await prisma.trayek.findMany({ where: { deletedAt: null } });
    const trayekByKode = new Map(trayeks.map((t) => [t.kodeTrayek.toUpperCase(), t]));
    const kelasAll = await prisma.katalogKelas.findMany({ where: { deletedAt: null } });
    const kelasByKode = new Map(kelasAll.map((k) => [k.kodeSeri.toUpperCase(), k]));

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const plat = String(r['Plat Nomor'] || r['platNomor'] || '').trim().toUpperCase();
      const nama = String(r['Nama Armada'] || r['namaArmada'] || '').trim();
      const namaSopirRaw = r['Supir Batangan'] || r['Nama Sopir'] || r['namaSopir'];
      const namaSopir = namaSopirRaw ? String(namaSopirRaw).trim() : null;
      const jenis = String(r['Jenis Trayek'] || r['jenisTrayek'] || defaultJenis).trim().toUpperCase() as 'AKDP' | 'AKAP';
      const ruteKode = String(r['Rute/Trayek'] || r['Rute'] || r['kodeTrayek'] || '').trim().toUpperCase();
      const kapasitas = Number(r['Kapasitas Kursi'] || r['kapasitasKursi'] || 30);
      const tahunRaw = r['Tahun Armada'] || r['tahunArmada'];
      const tahun = tahunRaw ? Number(tahunRaw) : null;
      const statusRaw = String(r['Status'] || r['status'] || 'AKTIF').trim().toUpperCase();
      const status = (['AKTIF', 'MAINTENANCE', 'NONAKTIF'].includes(statusRaw) ? statusRaw : 'AKTIF') as
        | 'AKTIF'
        | 'MAINTENANCE'
        | 'NONAKTIF';
      const seriRaw = String(r['Seri Armada'] || r['kodeSeri'] || '').trim().toUpperCase();
      const keterangan = r['Keterangan'] ? String(r['Keterangan']) : null;

      if (!plat || !nama) {
        errors.push(`Baris ${i + 2}: Plat nomor dan nama armada wajib diisi.`);
        skipped++;
        continue;
      }

      const trayek = trayekByKode.get(ruteKode) || trayeks.find((t) => t.jenisTrayek === jenis);
      if (!trayek) {
        errors.push(`Baris ${i + 2}: Rute "${ruteKode}" tidak ditemukan.`);
        skipped++;
        continue;
      }

      const exists = await prisma.armada.findUnique({ where: { platNomor: plat } });
      if (exists) {
        errors.push(`Baris ${i + 2}: Plat nomor ${plat} sudah terdaftar.`);
        skipped++;
        continue;
      }

      const created = await prisma.armada.create({
        data: {
          kodeArmada: String(r['ID Armada'] || r['kodeArmada'] || generateDocCode(jenis === 'AKAP' ? 'AKAP' : 'AKDP')),
          platNomor: plat,
          namaArmada: nama,
          namaSopir,
          jenisTrayek: jenis,
          trayekId: trayek.id,
          kapasitasKursi: Number.isFinite(kapasitas) && kapasitas > 0 ? kapasitas : 30,
          tahunArmada: tahun && Number.isFinite(tahun) ? tahun : null,
          status,
          keterangan,
        },
      });

      if (jenis === 'AKAP' && seriRaw && kelasByKode.has(seriRaw)) {
        await prisma.armadaKelas.create({
          data: { armadaId: created.id, katalogKelasId: kelasByKode.get(seriRaw)!.id },
        });
      }

      await prisma.armadaHistory.create({
        data: {
          armadaId: created.id,
          action: 'IMPORTED',
          changedByNama: req.user!.fullName,
          note: 'Diimpor dari file Excel.',
        },
      });

      imported++;
    }

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'IMPORT_ARMADA',
        module: 'armada',
        description: `Import Excel armada: ${imported} berhasil, ${skipped} dilewati.`,
      },
      req
    );

    res.json({ imported, skipped, errors });
  })
);

router.get(
  '/:id',
  requirePermission('armada.view'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const armada = await prisma.armada.findFirst({
      where: { id, deletedAt: null },
      include: {
        trayek: { include: { titikPemeriksaan: { orderBy: { urutan: 'asc' } } } },
        armadaKelas: { include: { katalogKelas: true } },
        histories: { orderBy: { createdAt: 'desc' }, take: 30 },
        _count: {
          select: {
            reportPenumpangs: { where: { deletedAt: null } },
            maintenanceCctvs: { where: { deletedAt: null } },
            pelanggarans: { where: { deletedAt: null } },
            buktiCctvs: { where: { deletedAt: null } },
          },
        },
      },
    });
    if (!armada) throw new AppError('Armada tidak ditemukan.', 404);
    res.json({
      data: {
        ...armada,
        kelas: armada.jenisTrayek === 'AKAP' ? armada.armadaKelas?.katalogKelas ?? null : null,
      },
    });
  })
);

router.post(
  '/',
  requirePermission('armada.create'),
  validateBody(armadaSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof armadaSchema>;
    let resolvedTrayekId = payload.trayekId ?? null;
    if (resolvedTrayekId) {
      const trayek = await prisma.trayek.findFirst({ where: { id: resolvedTrayekId, deletedAt: null } });
      if (!trayek) throw new AppError('Trayek tidak ditemukan.', 400);
    } else {
      const preferredKode = payload.jenisTrayek === 'AKDP' ? 'PKU-DUMAI' : undefined;
      const fallback =
        (preferredKode
          ? await prisma.trayek.findFirst({ where: { kodeTrayek: preferredKode, deletedAt: null } })
          : null) ||
        (await prisma.trayek.findFirst({ where: { jenisTrayek: payload.jenisTrayek, deletedAt: null }, orderBy: { id: 'asc' } }));
      if (!fallback) throw new AppError(`Belum ada trayek default untuk ${payload.jenisTrayek}.`, 400);
      resolvedTrayekId = fallback.id;
    }

    if (payload.jenisTrayek === 'AKAP' && !payload.katalogKelasId) {
      throw new AppError('Armada AKAP wajib memilih Seri / Katalog Kelas.', 400);
    }

    const created = await runTx(async (tx) => {
      const arm = await tx.armada.create({
        data: {
          kodeArmada: payload.kodeArmada?.trim() || generateDocCode(payload.jenisTrayek),
          platNomor: payload.platNomor.toUpperCase().trim(),
          namaArmada: payload.namaArmada.trim(),
          namaSopir: payload.namaSopir?.trim() || null,
          jenisTrayek: payload.jenisTrayek,
          trayekId: resolvedTrayekId!,
          kapasitasKursi: payload.kapasitasKursi,
          tahunArmada: payload.tahunArmada ?? null,
          status: payload.status,
          keterangan: payload.keterangan ?? null,
        },
      });

      if (payload.jenisTrayek === 'AKAP' && payload.katalogKelasId) {
        await tx.armadaKelas.create({
          data: { armadaId: arm.id, katalogKelasId: payload.katalogKelasId },
        });
      }

      await tx.armadaHistory.create({
        data: {
          armadaId: arm.id,
          action: 'CREATED',
          changedByNama: req.user!.fullName,
          note: `Armada ${arm.platNomor} (${arm.jenisTrayek}) ditambahkan.`,
        },
      });

      return tx.armada.findUnique({
        where: { id: arm.id },
        include: { trayek: true, armadaKelas: { include: { katalogKelas: true } } },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_ARMADA',
        module: 'armada',
        entityType: 'Armada',
        entityId: created!.id,
        description: `Menambahkan armada ${created!.platNomor} - ${created!.namaArmada} (${created!.jenisTrayek}).`,
      },
      req
    );

    res.status(201).json({
      data: {
        ...created,
        kelas: created!.jenisTrayek === 'AKAP' ? created!.armadaKelas?.katalogKelas ?? null : null,
      },
    });
  })
);

router.put(
  '/:id',
  requirePermission('armada.update'),
  validateBody(armadaSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof armadaSchema>;
    const existing = await prisma.armada.findFirst({
      where: { id, deletedAt: null },
      include: { armadaKelas: true },
    });
    if (!existing) throw new AppError('Armada tidak ditemukan.', 404);

    if (payload.jenisTrayek === 'AKAP' && !payload.katalogKelasId) {
      throw new AppError('Armada AKAP wajib memilih Seri / Katalog Kelas.', 400);
    }

    const resolvedTrayekId = payload.trayekId ?? existing.trayekId;

    const updated = await runTx(async (tx) => {
      await tx.armada.update({
        where: { id },
        data: {
          kodeArmada: payload.kodeArmada?.trim() || existing.kodeArmada,
          platNomor: payload.platNomor.toUpperCase().trim(),
          namaArmada: payload.namaArmada.trim(),
          namaSopir: payload.namaSopir?.trim() || null,
          jenisTrayek: payload.jenisTrayek,
          trayekId: resolvedTrayekId,
          kapasitasKursi: payload.kapasitasKursi,
          tahunArmada: payload.tahunArmada ?? null,
          status: payload.status,
          keterangan: payload.keterangan ?? null,
        },
      });

      if (payload.jenisTrayek === 'AKAP' && payload.katalogKelasId) {
        await tx.armadaKelas.upsert({
          where: { armadaId: id },
          update: { katalogKelasId: payload.katalogKelasId },
          create: { armadaId: id, katalogKelasId: payload.katalogKelasId },
        });
      } else {
        await tx.armadaKelas.deleteMany({ where: { armadaId: id } });
      }

      await tx.armadaHistory.create({
        data: {
          armadaId: id,
          action: 'UPDATED',
          changedByNama: req.user!.fullName,
          changesJson: {
            sebelum: { platNomor: existing.platNomor, status: existing.status, trayekId: existing.trayekId },
            sesudah: { platNomor: payload.platNomor.toUpperCase().trim(), status: payload.status, trayekId: payload.trayekId },
          },
          note: `Data armada ${payload.platNomor.toUpperCase().trim()} diperbarui.`,
        },
      });

      return tx.armada.findUnique({
        where: { id },
        include: { trayek: true, armadaKelas: { include: { katalogKelas: true } } },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_ARMADA',
        module: 'armada',
        entityType: 'Armada',
        entityId: id,
        description: `Memperbarui data armada ${updated!.platNomor}.`,
      },
      req
    );

    res.json({
      data: {
        ...updated,
        kelas: updated!.jenisTrayek === 'AKAP' ? updated!.armadaKelas?.katalogKelas ?? null : null,
      },
    });
  })
);

router.delete(
  '/:id',
  requirePermission('armada.delete'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.armada.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Armada tidak ditemukan.', 404);

    await prisma.armada.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'NONAKTIF' },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'DELETE_ARMADA',
        module: 'armada',
        entityType: 'Armada',
        entityId: id,
        description: `Menghapus (soft delete) armada ${existing.platNomor}.`,
      },
      req
    );

    res.json({ message: 'Armada berhasil dihapus.' });
  })
);

export default router;
