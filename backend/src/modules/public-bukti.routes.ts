import { Router } from 'express';
import { prisma } from '../config/prisma';
import { storage, sanitizeFileName } from '../config/storage';
import { publicLimiter } from '../middleware/rateLimit.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { getClientIp } from '../utils/audit';
import { formatDateOnly } from '../utils/pagination';

const router = Router();
router.use(publicLimiter);

async function resolveValidToken(rawToken: string) {
  const token = (rawToken || '').trim();
  if (!token || token.length < 8) {
    throw new AppError('Tautan bukti tidak valid.', 404);
  }

  const share = await prisma.publicShareToken.findUnique({
    where: { token },
    include: {
      buktiCctv: {
        include: {
          armada: { select: { platNomor: true, namaArmada: true, jenisTrayek: true } },
          katalogKelas: { select: { kodeSeri: true, namaSeri: true, warnaBadge: true } },
          files: {
            where: { uploadStatus: 'COMPLETED' },
            select: {
              id: true,
              kategori: true,
              subKategori: true,
              originalName: true,
              mimeType: true,
              fileSize: true,
              storageKey: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'asc' },
          },
        },
      },
    },
  });

  if (!share || !share.buktiCctv || share.buktiCctv.deletedAt) {
    throw new AppError('Tautan bukti CCTV tidak ditemukan.', 404);
  }
  if (share.isRevoked || !share.isActive) {
    throw new AppError('Akses tautan bukti ini telah dicabut oleh administrator.', 403);
  }
  if (share.expiresAt && share.expiresAt.getTime() < Date.now()) {
    throw new AppError('Masa berlaku tautan bukti ini telah berakhir.', 410);
  }

  return share;
}

/**
 * Endpoint publik TANPA login.
 * Hanya mengembalikan tepat SATU record bukti sesuai token yang valid.
 * Tidak pernah mengekspos ID internal database, storageKey, path disk, atau daftar data lain.
 */
router.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const share = await resolveValidToken(String(req.params.token));
    const b = share.buktiCctv;

    // Catat log akses view
    await Promise.all([
      prisma.publicShareToken.update({
        where: { id: share.id },
        data: { accessCount: { increment: 1 }, lastAccessedAt: new Date() },
      }),
      prisma.publicShareAccessLog.create({
        data: {
          shareId: share.id,
          action: 'VIEW',
          ipAddress: getClientIp(req),
          userAgent: String(req.headers['user-agent'] || '').slice(0, 250),
        },
      }),
    ]);

    res.json({
      data: {
        kodeBukti: b.kodeBukti,
        judul: b.judul,
        platNomor: b.armada.platNomor,
        namaArmada: b.armada.namaArmada,
        jenisTrayek: b.armada.jenisTrayek,
        seri: b.armada.jenisTrayek === 'AKAP' && b.katalogKelas ? { kodeSeri: b.katalogKelas.kodeSeri, warnaBadge: b.katalogKelas.warnaBadge } : null,
        rute: b.ruteLabel,
        tanggalKejadian: formatDateOnly(b.tanggalKejadian),
        jamKejadian: b.jamKejadian,
        namaSopir: b.namaSopir,
        catatan: b.catatan,
        allowDownload: share.allowDownload,
        expiresAt: share.expiresAt,
        files: b.files.map((f) => ({
          fileId: f.id,
          kategori: f.kategori,
          subKategori: f.subKategori,
          originalName: f.originalName,
          mimeType: f.mimeType,
          fileSize: Number(f.fileSize),
          streamUrl: `/api/public/bukti/${share.token}/files/${f.id}/stream`,
          downloadUrl: share.allowDownload ? `/api/public/bukti/${share.token}/files/${f.id}/download` : null,
        })),
      },
    });
  })
);

router.get(
  '/:token/files/:fileId/stream',
  asyncHandler(async (req, res) => {
    const share = await resolveValidToken(String(req.params.token));
    const fileId = Number(req.params.fileId);
    const file = share.buktiCctv.files.find((f) => f.id === fileId);
    if (!file || !(await storage.exists(file.storageKey))) {
      throw new AppError('File bukti tidak ditemukan.', 404);
    }

    const result = await storage.getReadStream(file.storageKey, req.headers.range);

    // Log hanya request awal (bukan tiap byte range)
    if (!req.headers.range || req.headers.range.startsWith('bytes=0-')) {
      prisma.publicShareAccessLog
        .create({
          data: {
            shareId: share.id,
            action: 'STREAM',
            fileName: file.originalName,
            ipAddress: getClientIp(req),
            userAgent: String(req.headers['user-agent'] || '').slice(0, 250),
          },
        })
        .catch(() => undefined);
    }

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', file.mimeType);
    if (file.kategori === 'DOKUMEN_PDF') {
      res.setHeader('Content-Disposition', `inline; filename="${sanitizeFileName(file.originalName)}"`);
    }

    if (result.isPartial) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${result.start}-${result.end}/${result.totalSize}`);
      res.setHeader('Content-Length', String(result.end - result.start + 1));
    } else {
      res.setHeader('Content-Length', String(result.totalSize));
    }
    result.stream.pipe(res);
  })
);

router.get(
  '/:token/files/:fileId/download',
  asyncHandler(async (req, res) => {
    const share = await resolveValidToken(String(req.params.token));
    if (!share.allowDownload) {
      throw new AppError('Pemilik tautan menonaktifkan izin unduhan untuk bukti ini.', 403);
    }

    const fileId = Number(req.params.fileId);
    const file = share.buktiCctv.files.find((f) => f.id === fileId);
    if (!file || !(await storage.exists(file.storageKey))) {
      throw new AppError('File bukti tidak ditemukan.', 404);
    }

    await prisma.publicShareAccessLog.create({
      data: {
        shareId: share.id,
        action: 'DOWNLOAD',
        fileName: file.originalName,
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 250),
      },
    });

    const result = await storage.getReadStream(file.storageKey);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFileName(file.originalName)}"`);
    res.setHeader('Content-Length', String(result.totalSize));
    result.stream.pipe(res);
  })
);

export default router;
