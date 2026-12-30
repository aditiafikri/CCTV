import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';

export class AppError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    message: `Endpoint tidak ditemukan: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(
  err: Error & { statusCode?: number; code?: string },
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ message: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      message: 'Validasi input gagal.',
      errors: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        message: 'Data duplikat: nilai unik sudah terdaftar di sistem.',
        target: err.meta?.target,
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({ message: 'Data yang diminta tidak ditemukan.' });
      return;
    }
    if (err.code === 'P2003') {
      res.status(400).json({ message: 'Relasi data tidak valid atau data masih digunakan oleh modul lain.' });
      return;
    }
  }

  if (err.statusCode) {
    res.status(err.statusCode).json({ message: err.message });
    return;
  }

  console.error('[SERVER ERROR]', err);
  res.status(500).json({
    message:
      process.env.NODE_ENV === 'production'
        ? 'Terjadi kesalahan pada server.'
        : err.message || 'Terjadi kesalahan internal server.',
  });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
