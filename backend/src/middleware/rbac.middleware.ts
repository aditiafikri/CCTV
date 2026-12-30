import { NextFunction, Request, Response } from 'express';

export function requirePermission(...permissions: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Autentikasi diperlukan.' });
      return;
    }

    // Super Admin selalu memiliki seluruh akses
    if (req.user.roleCode === 'SUPER_ADMIN') {
      next();
      return;
    }

    const hasAll = permissions.every((perm) => req.user!.permissions.includes(perm));
    if (!hasAll) {
      res.status(403).json({
        message: 'Anda tidak memiliki hak akses untuk melakukan tindakan ini.',
        requiredPermissions: permissions,
      });
      return;
    }
    next();
  };
}

export function requireAnyPermission(...permissions: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Autentikasi diperlukan.' });
      return;
    }
    if (req.user.roleCode === 'SUPER_ADMIN') {
      next();
      return;
    }
    const ok = permissions.some((p) => req.user!.permissions.includes(p));
    if (!ok) {
      res.status(403).json({ message: 'Akses ditolak untuk role Anda.' });
      return;
    }
    next();
  };
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Autentikasi diperlukan.' });
      return;
    }
    if (!roles.includes(req.user.roleCode)) {
      res.status(403).json({ message: 'Hak akses role tidak mencukupi.' });
      return;
    }
    next();
  };
}
