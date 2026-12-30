import { Router } from 'express';
import { hashPassword, verifyPassword } from '../utils/password';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { requireAuth, signSessionToken } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { authLimiter } from '../middleware/rateLimit.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { logActivity } from '../utils/audit';

const router = Router();

const loginSchema = z.object({
  username: z.string().min(1, 'Username atau email wajib diisi'),
  password: z.string().min(1, 'Password wajib diisi'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi'),
  newPassword: z.string().min(8, 'Password baru minimal 8 karakter'),
});

router.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { username, password } = req.body as z.infer<typeof loginSchema>;
    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username }, { email: username }],
        deletedAt: null,
      },
      include: {
        role: {
          include: { rolePermissions: { include: { permission: true } } },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError('Username/email atau password salah.', 401);
    }

    const match = await verifyPassword(password, user.passwordHash);
    if (!match) {
      throw new AppError('Username/email atau password salah.', 401);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signSessionToken({
      id: user.id,
      username: user.username,
      roleCode: user.role.code,
    });

    res.cookie(env.cookieName, token, {
      httpOnly: true,
      secure: env.cookieSecure,
      sameSite: 'lax',
      maxAge: 12 * 60 * 60 * 1000,
    });

    await logActivity(
      {
        userId: user.id,
        userNama: user.fullName,
        userRole: user.role.code,
        action: 'LOGIN',
        module: 'auth',
        entityType: 'User',
        entityId: user.id,
        description: `Pengguna ${user.username} berhasil login.`,
      },
      req
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        jabatan: user.jabatan,
        phone: user.phone,
        roleId: user.roleId,
        roleCode: user.role.code,
        roleName: user.role.name,
        permissions: user.role.rolePermissions.map((rp) => rp.permission.code),
      },
    });
  })
);

router.post(
  '/logout',
  asyncHandler(async (_req, res) => {
    res.clearCookie(env.cookieName, { httpOnly: true, sameSite: 'lax' });
    res.json({ message: 'Logout berhasil.' });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        jabatan: true,
        phone: true,
        lastLoginAt: true,
      },
    });
    res.json({
      user: {
        ...user,
        roleId: req.user!.roleId,
        roleCode: req.user!.roleCode,
        roleName: req.user!.roleName,
        permissions: req.user!.permissions,
      },
    });
  })
);

router.put(
  '/change-password',
  requireAuth,
  validateBody(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new AppError('Pengguna tidak ditemukan.', 404);

    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) throw new AppError('Password saat ini tidak sesuai.', 400);

    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CHANGE_PASSWORD',
        module: 'auth',
        entityType: 'User',
        entityId: user.id,
        description: `Pengguna ${user.username} mengubah password.`,
      },
      req
    );

    res.json({ message: 'Password berhasil diperbarui.' });
  })
);

export default router;
