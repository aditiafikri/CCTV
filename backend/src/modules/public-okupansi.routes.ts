import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import {
  queryOccupancy,
  renderExecutiveOccupancyPdf,
  OkupansiShareRecord,
} from './okupansi.routes';

const router = Router();

async function resolveValidShare(token: string) {
  const cleanToken = token.trim();
  if (!cleanToken || cleanToken.length < 16) {
    throw new AppError('Tautan laporan tidak valid.', 404);
  }
  const key = `okupansi_share_${cleanToken}`;
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  if (!row || row.category !== 'okupansi_share') {
    throw new AppError('Tautan laporan tidak ditemukan.', 404);
  }
  const record = row.value as unknown as OkupansiShareRecord;
  if (!record.isActive) {
    throw new AppError('Tautan laporan ini telah dicabut oleh pengelola.', 410);
  }
  if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
    throw new AppError('Masa berlaku tautan laporan ini telah berakhir.', 410);
  }
  return { key, record };
}

router.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const { key, record } = await resolveValidShare(String(req.params.token));

    const updatedRecord: OkupansiShareRecord = {
      ...record,
      accessCount: (record.accessCount || 0) + 1,
      lastAccessedAt: new Date().toISOString(),
    };

    await prisma.systemSetting.update({
      where: { key },
      data: { value: updatedRecord as unknown as Prisma.InputJsonValue },
    });

    const data = await queryOccupancy({
      jenisTrayek: record.jenisTrayek,
      bulan: record.bulan,
      tahun: record.tahun,
      onlyFinal: record.onlyFinal,
    });

    res.json({
      share: {
        judul: updatedRecord.judul,
        catatanPimpinan: updatedRecord.catatanPimpinan,
        createdBy: updatedRecord.createdBy,
        createdAt: updatedRecord.createdAt,
        expiresAt: updatedRecord.expiresAt,
        accessCount: updatedRecord.accessCount,
      },
      data,
    });
  })
);

router.get(
  '/:token/pdf',
  asyncHandler(async (req, res) => {
    const { record } = await resolveValidShare(String(req.params.token));
    const data = await queryOccupancy({
      jenisTrayek: record.jenisTrayek,
      bulan: record.bulan,
      tahun: record.tahun,
      onlyFinal: record.onlyFinal,
    });
    await renderExecutiveOccupancyPdf(res, data, {
      judul: record.judul,
      catatanPimpinan: record.catatanPimpinan,
    });
  })
);

export default router;
