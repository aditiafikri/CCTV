import { Request } from 'express';
import { prisma } from '../config/prisma';
import { Prisma } from '@prisma/client';

export interface AuditPayload {
  userId?: number | null;
  userNama: string;
  userRole?: string | null;
  action: string;
  module: string;
  entityType?: string;
  entityId?: string | number;
  description: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

export function getClientIp(req?: Request): string | null {
  if (!req) return null;
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || null;
}

export async function logActivity(payload: AuditPayload, req?: Request): Promise<void> {
  try {
    await prisma.activityLog.create({
      data: {
        userId: payload.userId ?? req?.user?.id ?? null,
        userNama: payload.userNama || req?.user?.fullName || 'Sistem',
        userRole: payload.userRole ?? req?.user?.roleCode ?? null,
        action: payload.action,
        module: payload.module,
        entityType: payload.entityType ?? null,
        entityId: payload.entityId !== undefined ? String(payload.entityId) : null,
        description: payload.description.slice(0, 500),
        metadata: payload.metadata ? (payload.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
        ipAddress: payload.ipAddress ?? getClientIp(req),
      },
    });
  } catch (err) {
    console.error('[AUDIT LOG ERROR]', err);
  }
}
