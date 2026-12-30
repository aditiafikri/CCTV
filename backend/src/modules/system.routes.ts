import { Router } from 'express';
import { hashPassword } from '../utils/password';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma, runTx } from '../config/prisma';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { buildPaginatedResponse, parsePagination, parseDateOnly } from '../utils/pagination';
import { logActivity } from '../utils/audit';

export const usersRouter = Router();
usersRouter.use(requireAuth);

const createUserSchema = z.object({
  username: z.string().min(3).max(60),
  email: z.string().email(),
  fullName: z.string().min(2).max(150),
  password: z.string().min(8, 'Password minimal 8 karakter'),
  phone: z.string().max(30).optional().nullable(),
  jabatan: z.string().max(100).optional().nullable(),
  roleId: z.coerce.number().int().positive(),
  isActive: z.boolean().default(true),
});

const updateUserSchema = createUserSchema.omit({ password: true }).extend({
  password: z.string().min(8).optional().or(z.literal('')),
});

usersRouter.get(
  '/',
  requirePermission('users.manage'),
  asyncHandler(async (_req, res) => {
    const data = await prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        phone: true,
        jabatan: true,
        isActive: true,
        lastLoginAt: true,
        roleId: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ data });
  })
);

usersRouter.get(
  '/roles',
  requirePermission('users.manage'),
  asyncHandler(async (_req, res) => {
    const [roles, permissions] = await Promise.all([
      prisma.role.findMany({
        include: { rolePermissions: { select: { permissionId: true } } },
        orderBy: { id: 'asc' },
      }),
      prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] }),
    ]);
    res.json({
      roles: roles.map((r) => ({
        ...r,
        permissionIds: r.rolePermissions.map((rp) => rp.permissionId),
      })),
      permissions,
    });
  })
);

usersRouter.put(
  '/roles/:roleId/permissions',
  requirePermission('users.manage'),
  asyncHandler(async (req, res) => {
    const roleId = Number(req.params.roleId);
    const permissionIds = z.array(z.coerce.number().int().positive()).parse(req.body.permissionIds);
    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new AppError('Role tidak ditemukan.', 404);
    if (role.code === 'SUPER_ADMIN') {
      throw new AppError('Hak akses SUPER_ADMIN selalu penuh dan tidak dapat dibatasi.', 400);
    }

    await runTx(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissionIds.length) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
        });
      }
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_ROLE_PERMISSIONS',
        module: 'users',
        entityType: 'Role',
        entityId: role.code,
        description: `Memperbarui ${permissionIds.length} hak akses untuk role ${role.name}.`,
      },
      req
    );

    res.json({ message: 'Hak akses role berhasil diperbarui.' });
  })
);

usersRouter.post(
  '/',
  requirePermission('users.manage'),
  validateBody(createUserSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof createUserSchema>;
    const passwordHash = await hashPassword(payload.password);
    const created = await prisma.user.create({
      data: {
        username: payload.username.trim().toLowerCase(),
        email: payload.email.trim().toLowerCase(),
        fullName: payload.fullName.trim(),
        passwordHash,
        phone: payload.phone ?? null,
        jabatan: payload.jabatan ?? null,
        roleId: payload.roleId,
        isActive: payload.isActive,
      },
      select: { id: true, username: true, email: true, fullName: true, roleId: true, isActive: true, role: true },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_USER',
        module: 'users',
        entityType: 'User',
        entityId: created.id,
        description: `Menambahkan pengguna baru ${created.username}.`,
      },
      req
    );

    res.status(201).json({ data: created });
  })
);

usersRouter.put(
  '/:id',
  requirePermission('users.manage'),
  validateBody(updateUserSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof updateUserSchema>;
    const data: Prisma.UserUpdateInput = {
      username: payload.username.trim().toLowerCase(),
      email: payload.email.trim().toLowerCase(),
      fullName: payload.fullName.trim(),
      phone: payload.phone ?? null,
      jabatan: payload.jabatan ?? null,
      role: { connect: { id: payload.roleId } },
      isActive: payload.isActive,
    };
    if (payload.password && payload.password.length >= 8) {
      data.passwordHash = await hashPassword(payload.password);
    }

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: { id: true, username: true, email: true, fullName: true, roleId: true, isActive: true, role: true },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_USER',
        module: 'users',
        entityType: 'User',
        entityId: id,
        description: `Memperbarui pengguna ${updated.username}.`,
      },
      req
    );

    res.json({ data: updated });
  })
);

usersRouter.delete(
  '/:id',
  requirePermission('users.manage'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user!.id) {
      throw new AppError('Tidak dapat menghapus akun yang sedang login.', 400);
    }
    await prisma.user.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    res.json({ message: 'Pengguna berhasil dinonaktifkan.' });
  })
);

// =============================
// ACTIVITY LOGS
// =============================
export const logsRouter = Router();
logsRouter.use(requireAuth, requirePermission('logs.view'));

logsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const moduleFilter = (req.query.module as string | undefined)?.trim();
    const actionFilter = (req.query.action as string | undefined)?.trim();
    const search = (req.query.search as string | undefined)?.trim();
    const startDate = parseDateOnly(req.query.startDate as string | undefined);
    const endDate = parseDateOnly(req.query.endDate as string | undefined);
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, 20, 100);

    const where: Prisma.ActivityLogWhereInput = {
      ...(moduleFilter ? { module: moduleFilter } : {}),
      ...(actionFilter ? { action: { contains: actionFilter } } : {}),
      ...(startDate || endDate
        ? {
            createdAt: {
              ...(startDate ? { gte: startDate } : {}),
              ...(endDate ? { lt: new Date(endDate.getTime() + 86400000) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { userNama: { contains: search } },
              { description: { contains: search } },
              { entityId: { contains: search } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.activityLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit }),
      prisma.activityLog.count({ where }),
    ]);

    res.json(buildPaginatedResponse(rows, total, page, limit));
  })
);

// =============================
// NOTIFICATIONS
// =============================
export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const where: Prisma.NotificationWhereInput = {
      OR: [{ userId: null }, { userId: req.user!.id }],
    };
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 30 }),
      prisma.notification.count({ where: { ...where, isRead: false } }),
    ]);
    res.json({ data: items, unreadCount });
  })
);

notificationsRouter.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await prisma.notification.update({ where: { id }, data: { isRead: true } });
    res.json({ message: 'Notifikasi ditandai sudah dibaca.' });
  })
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { OR: [{ userId: null }, { userId: req.user!.id }], isRead: false },
      data: { isRead: true },
    });
    res.json({ message: 'Semua notifikasi ditandai sudah dibaca.' });
  })
);

// =============================
// GLOBAL SEARCH
// =============================
export const searchRouter = Router();
searchRouter.use(requireAuth);

searchRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.json({ armada: [], reports: [], maintenance: [], pelanggaran: [], bukti: [] });
      return;
    }

    const startDate = parseDateOnly(req.query.startDate as string | undefined);
    const endDate = parseDateOnly(req.query.endDate as string | undefined);
    const dateRange =
      startDate || endDate
        ? {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lt: new Date(endDate.getTime() + 86400000) } : {}),
          }
        : undefined;

    const [armada, reports, maintenance, pelanggaran, bukti] = await Promise.all([
      prisma.armada.findMany({
        where: {
          deletedAt: null,
          OR: [{ platNomor: { contains: q } }, { namaArmada: { contains: q } }, { kodeArmada: { contains: q } }],
        },
        select: { id: true, platNomor: true, namaArmada: true, jenisTrayek: true, status: true },
        take: 6,
      }),
      prisma.reportPenumpang.findMany({
        where: {
          deletedAt: null,
          ...(dateRange ? { tanggalPerjalanan: dateRange } : {}),
          OR: [
            { nomorReport: { contains: q } },
            { namaSopir: { contains: q } },
            { namaCrew: { contains: q } },
            { armada: { platNomor: { contains: q } } },
            { backupArmadaLabel: { contains: q } },
            { trayek: { kodeTrayek: { contains: q } } },
          ],
        },
        select: {
          id: true,
          nomorReport: true,
          jenisTrayek: true,
          namaSopir: true,
          tanggalPerjalanan: true,
          isBackupArmada: true,
          backupArmadaLabel: true,
          armada: { select: { platNomor: true } },
        },
        take: 6,
      }),
      prisma.maintenanceCctv.findMany({
        where: {
          deletedAt: null,
          ...(dateRange ? { tanggalLaporan: dateRange } : {}),
          OR: [
            { nomorLaporan: { contains: q } },
            { jenisMasalah: { contains: q } },
            { armada: { platNomor: { contains: q } } },
          ],
        },
        select: {
          id: true,
          nomorLaporan: true,
          jenisTrayek: true,
          jenisMasalah: true,
          status: true,
          armada: { select: { platNomor: true } },
        },
        take: 6,
      }),
      prisma.pelanggaran.findMany({
        where: {
          deletedAt: null,
          ...(dateRange ? { tanggalKejadian: dateRange } : {}),
          OR: [
            { nomorLaporan: { contains: q } },
            { jenisPelanggaran: { contains: q } },
            { namaSopir: { contains: q } },
            { armada: { platNomor: { contains: q } } },
          ],
        },
        select: {
          id: true,
          nomorLaporan: true,
          jenisTrayek: true,
          jenisPelanggaran: true,
          status: true,
          armada: { select: { platNomor: true } },
        },
        take: 6,
      }),
      prisma.buktiCctv.findMany({
        where: {
          deletedAt: null,
          ...(dateRange ? { tanggalKejadian: dateRange } : {}),
          OR: [
            { kodeBukti: { contains: q } },
            { judul: { contains: q } },
            { armada: { platNomor: { contains: q } } },
          ],
        },
        select: { id: true, kodeBukti: true, judul: true, jenisTrayek: true, armada: { select: { platNomor: true } } },
        take: 6,
      }),
    ]);

    res.json({ armada, reports, maintenance, pelanggaran, bukti });
  })
);

// =============================
// SYSTEM SETTINGS
// =============================
export const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    const map: Record<string, unknown> = {};
    for (const r of rows) {
      map[r.key] = r.value;
    }
    res.json({ data: rows, map });
  })
);

settingsRouter.put(
  '/:key',
  requirePermission('settings.manage'),
  asyncHandler(async (req, res) => {
    const key = String(req.params.key);
    const { value, description, category } = req.body as {
      value: Prisma.InputJsonValue;
      description?: string;
      category?: string;
    };
    const updated = await prisma.systemSetting.upsert({
      where: { key },
      update: { value, updatedBy: req.user!.fullName },
      create: {
        key,
        value,
        category: category || 'general',
        description: description || null,
        updatedBy: req.user!.fullName,
      },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPDATE_SETTING',
        module: 'settings',
        entityType: 'SystemSetting',
        entityId: key,
        description: `Memperbarui pengaturan sistem "${key}".`,
      },
      req
    );

    res.json({ data: updated });
  })
);
