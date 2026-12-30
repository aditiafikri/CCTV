import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { AuthUser } from '../types/express';

interface JwtPayload {
  sub: number;
  username: string;
  roleCode: string;
}

export async function loadAuthUser(userId: number): Promise<AuthUser | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true, deletedAt: null },
    include: {
      role: {
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      },
    },
  });

  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    roleId: user.roleId,
    roleCode: user.role.code,
    roleName: user.role.name,
    permissions: user.role.rolePermissions.map((rp) => rp.permission.code),
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    let token: string | undefined;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.cookies && req.cookies[env.cookieName]) {
      token = req.cookies[env.cookieName];
    }

    if (!token) {
      res.status(401).json({ message: 'Sesi tidak ditemukan. Silakan login terlebih dahulu.' });
      return;
    }

    const decoded = jwt.verify(token, env.jwtSecret) as unknown as JwtPayload;
    const authUser = await loadAuthUser(Number(decoded.sub));
    if (!authUser) {
      res.status(401).json({ message: 'Akun tidak aktif atau tidak ditemukan.' });
      return;
    }

    req.user = authUser;
    next();
  } catch {
    res.status(401).json({ message: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
  }
}

export function signSessionToken(user: { id: number; username: string; roleCode: string }): string {
  return jwt.sign(
    { sub: user.id, username: user.username, roleCode: user.roleCode },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
  );
}
