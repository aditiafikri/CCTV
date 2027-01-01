import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma, runTx } from '../config/prisma';
import { env } from '../config/env';
import {
  storage,
  isAllowedVideo,
  isAllowedPdf,
  validateMagicBytes,
  sanitizeFileName,
} from '../config/storage';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { buildPaginatedResponse, parsePagination, parseDateOnly } from '../utils/pagination';
import { generateDocCode, generateShareToken, generateUploadId } from '../utils/codeGenerator';
import { logActivity } from '../utils/audit';
import { createNotification } from '../utils/notification';

const router = Router();
router.use(requireAuth);

const chunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const directPdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxPdfSizeBytes },
});

const buktiSchema = z.object({
  judul: z.string().min(3, 'Judul bukti wajib diisi').max(200),
  armadaId: z.coerce.number().int().positive('Armada wajib dipilih'),
  tanggalKejadian: z.string().min(8),
  jamKejadian: z.string().max(10).optional(),
  ruteLabel: z.string().max(150).optional(),
  namaSopir: z.string().max(120).optional().default(''),
  namaCrew: z.string().max(120).optional().nullable(),
  catatan: z.string().optional().nullable(),
  reportPenumpangIds: z.array(z.coerce.number().int().positive()).optional(),
  pelanggaranIds: z.array(z.coerce.number().int().positive()).optional(),
});

const uploadInitSchema = z.object({
  buktiCctvId: z.coerce.number().int().positive(),
  kategori: z.enum(['VIDEO', 'DOKUMEN_PDF']),
  subKategori: z.string().max(80).optional().nullable(),
  originalName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(100),
  totalSize: z.coerce.number().int().positive(),
  chunkSize: z.coerce.number().int().positive().max(10 * 1024 * 1024).default(5 * 1024 * 1024),
});

const shareCreateSchema = z.object({
  label: z.string().max(120).optional().nullable(),
  expiresAt: z.string().optional().nullable(),
  allowDownload: z.boolean().default(true),
});

const shareUpdateSchema = z.object({
  label: z.string().max(120).optional().nullable(),
  expiresAt: z.string().optional().nullable(),
  allowDownload: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

router.get(
  '/',
  requirePermission('bukti.view'),
  asyncHandler(async (req, res) => {
    const jenisTrayek = req.query.jenisTrayek as 'AKDP' | 'AKAP' | undefined;
    const search = (req.query.search as string | undefined)?.trim();
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, 12, 100);

    const where: Prisma.BuktiCctvWhereInput = {
      deletedAt: null,
      ...(jenisTrayek ? { jenisTrayek } : {}),
      ...(search
        ? {
            OR: [
              { kodeBukti: { contains: search } },
              { judul: { contains: search } },
              { namaSopir: { contains: search } },
              { ruteLabel: { contains: search } },
              { armada: { platNomor: { contains: search } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.buktiCctv.findMany({
        where,
        include: {
          armada: { select: { id: true, platNomor: true, namaArmada: true, jenisTrayek: true } },
          katalogKelas: { select: { id: true, kodeSeri: true, namaSeri: true, warnaBadge: true } },
          files: { orderBy: { createdAt: 'desc' } },
          reportLinks: { include: { reportPenumpang: { select: { id: true, nomorReport: true, tanggalPerjalanan: true } } } },
          pelanggaranLinks: { include: { pelanggaran: { select: { id: true, nomorLaporan: true, jenisPelanggaran: true } } } },
          shareTokens: {
            include: { _count: { select: { accessLogs: true } } },
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: [{ tanggalKejadian: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.buktiCctv.count({ where }),
    ]);

    res.json(
      buildPaginatedResponse(
        rows.map((r) => ({
          ...r,
          shareTokens: r.shareTokens.map((t) => ({
            ...t,
            shareUrl: `${env.publicAppUrl}/bukti/${t.token}`,
          })),
        })),
        total,
        page,
        limit
      )
    );
  })
);

router.post(
  '/',
  requirePermission('bukti.upload'),
  validateBody(buktiSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof buktiSchema>;
    const armada = await prisma.armada.findFirst({
      where: { id: payload.armadaId, deletedAt: null },
      include: { trayek: true, armadaKelas: true },
    });
    if (!armada) throw new AppError('Armada tidak ditemukan.', 400);

    const tgl = parseDateOnly(payload.tanggalKejadian);
    if (!tgl) throw new AppError('Format tanggal kejadian tidak valid.', 400);

    const kodeBukti = generateDocCode('BKT', tgl);

    const created = await prisma.buktiCctv.create({
      data: {
        kodeBukti,
        judul: payload.judul.trim(),
        armadaId: armada.id,
        jenisTrayek: armada.jenisTrayek,
        katalogKelasId: armada.jenisTrayek === 'AKAP' ? armada.armadaKelas?.katalogKelasId ?? null : null,
        tanggalKejadian: tgl,
        jamKejadian: payload.jamKejadian?.trim() || '',
        ruteLabel: payload.ruteLabel?.trim() || `${armada.trayek.kotaAsal} - ${armada.trayek.kotaTujuan}`,
        namaSopir: payload.namaSopir?.trim() || armada.namaSopir?.trim() || '-',
        namaCrew: payload.namaCrew?.trim() || null,
        picPengunggahId: req.user!.id,
        picPengunggahNama: req.user!.fullName,
        catatan: payload.catatan ?? null,
        reportLinks: payload.reportPenumpangIds?.length
          ? { create: payload.reportPenumpangIds.map((rid) => ({ reportPenumpangId: rid })) }
          : undefined,
        pelanggaranLinks: payload.pelanggaranIds?.length
          ? { create: payload.pelanggaranIds.map((pid) => ({ pelanggaranId: pid })) }
          : undefined,
      },
      include: { armada: true, katalogKelas: true, files: true, shareTokens: true },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_BUKTI_CCTV',
        module: 'bukti_cctv',
        entityType: 'BuktiCctv',
        entityId: created.kodeBukti,
        description: `Membuat record bukti CCTV ${created.kodeBukti} (${armada.platNomor}).`,
      },
      req
    );

    await createNotification({
      type: 'INFO',
      module: 'bukti_cctv',
      title: `Bukti CCTV Baru: ${created.kodeBukti}`,
      message: `${armada.platNomor} - ${created.judul}`,
      linkPath: `/bukti-cctv?highlight=${created.id}`,
    });

    res.status(201).json({ data: created });
  })
);

router.put(
  '/:id',
  requirePermission('bukti.update'),
  validateBody(buktiSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const payload = req.body as z.infer<typeof buktiSchema>;
    const existing = await prisma.buktiCctv.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Bukti CCTV tidak ditemukan.', 404);

    const armada = await prisma.armada.findFirst({
      where: { id: payload.armadaId, deletedAt: null },
      include: { trayek: true, armadaKelas: true },
    });
    if (!armada) throw new AppError('Armada tidak ditemukan.', 400);

    const tgl = parseDateOnly(payload.tanggalKejadian) || existing.tanggalKejadian;

    const updated = await runTx(async (tx) => {
      if (payload.reportPenumpangIds !== undefined) {
        await tx.buktiReportLink.deleteMany({ where: { buktiCctvId: id } });
      }
      if (payload.pelanggaranIds !== undefined) {
        await tx.buktiPelanggaranLink.deleteMany({ where: { buktiCctvId: id } });
      }

      return tx.buktiCctv.update({
        where: { id },
        data: {
          judul: payload.judul.trim(),
          armadaId: armada.id,
          jenisTrayek: armada.jenisTrayek,
          katalogKelasId: armada.jenisTrayek === 'AKAP' ? armada.armadaKelas?.katalogKelasId ?? null : null,
          tanggalKejadian: tgl,
          jamKejadian:
            payload.jamKejadian !== undefined ? payload.jamKejadian.trim() : existing.jamKejadian,
          ruteLabel: payload.ruteLabel?.trim() || `${armada.trayek.kotaAsal} - ${armada.trayek.kotaTujuan}`,
          namaSopir: payload.namaSopir?.trim() || armada.namaSopir?.trim() || '-',
          namaCrew: payload.namaCrew !== undefined ? payload.namaCrew?.trim() || null : existing.namaCrew,
          catatan: payload.catatan !== undefined ? payload.catatan ?? null : existing.catatan,
          reportLinks:
            payload.reportPenumpangIds && payload.reportPenumpangIds.length
              ? { create: payload.reportPenumpangIds.map((rid) => ({ reportPenumpangId: rid })) }
              : undefined,
          pelanggaranLinks:
            payload.pelanggaranIds && payload.pelanggaranIds.length
              ? { create: payload.pelanggaranIds.map((pid) => ({ pelanggaranId: pid })) }
              : undefined,
        },
        include: { armada: true, katalogKelas: true, files: true, shareTokens: true },
      });
    });

    res.json({ data: updated });
  })
);

// =============================
// RESUMABLE CHUNKED UPLOAD
// =============================

router.post(
  '/uploads/init',
  requirePermission('bukti.upload'),
  validateBody(uploadInitSchema),
  asyncHandler(async (req, res) => {
    const payload = req.body as z.infer<typeof uploadInitSchema>;
    const bukti = await prisma.buktiCctv.findFirst({ where: { id: payload.buktiCctvId, deletedAt: null } });
    if (!bukti) throw new AppError('Record bukti CCTV tidak ditemukan.', 404);

    if (payload.kategori === 'VIDEO') {
      if (!isAllowedVideo(payload.mimeType, payload.originalName)) {
        throw new AppError('Format video hanya mendukung MP4, MOV, atau WebM.', 400);
      }
      if (payload.totalSize > env.maxFileSizeBytes) {
        throw new AppError(`Ukuran video melebihi batas maksimal ${env.maxFileSizeBytes / (1024 * 1024)} MB.`, 400);
      }
    } else {
      if (!isAllowedPdf(payload.mimeType, payload.originalName)) {
        throw new AppError('Format dokumen pendukung hanya mendukung PDF.', 400);
      }
      if (payload.totalSize > env.maxPdfSizeBytes) {
        throw new AppError(`Ukuran PDF melebihi batas maksimal ${env.maxPdfSizeBytes / (1024 * 1024)} MB.`, 400);
      }
    }

    const totalChunks = Math.ceil(payload.totalSize / payload.chunkSize);
    const uploadId = generateUploadId();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const session = await prisma.uploadSession.create({
      data: {
        uploadId,
        buktiCctvId: payload.buktiCctvId,
        userId: req.user!.id,
        kategori: payload.kategori,
        subKategori: payload.subKategori || (payload.kategori === 'VIDEO' ? 'Video CCTV' : 'Dokumen Pendukung'),
        originalName: sanitizeFileName(payload.originalName),
        mimeType: payload.mimeType,
        totalSize: BigInt(payload.totalSize),
        chunkSize: payload.chunkSize,
        totalChunks,
        uploadedChunks: [],
        status: 'UPLOADING',
        expiresAt,
      },
    });

    res.status(201).json({
      uploadId: session.uploadId,
      chunkSize: session.chunkSize,
      totalChunks: session.totalChunks,
      uploadedChunks: [],
    });
  })
);

router.put(
  '/uploads/:uploadId/chunk/:index',
  requirePermission('bukti.upload'),
  chunkUpload.single('chunk'),
  asyncHandler(async (req, res) => {
    const uploadId = String(req.params.uploadId);
    const chunkIndex = Number(req.params.index);
    const session = await prisma.uploadSession.findUnique({ where: { uploadId } });
    if (!session) throw new AppError('Sesi upload tidak ditemukan atau kedaluwarsa.', 404);
    if (session.status !== 'UPLOADING') throw new AppError('Sesi upload sudah tidak aktif.', 400);
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
      throw new AppError('Indeks chunk tidak valid.', 400);
    }

    const buf = req.file?.buffer;
    if (!buf || buf.length === 0) throw new AppError('Data chunk kosong.', 400);

    // Validasi magic bytes pada chunk pertama
    if (chunkIndex === 0 && !validateMagicBytes(buf, session.kategori)) {
      await storage.cleanupChunks(uploadId);
      await prisma.uploadSession.update({ where: { uploadId }, data: { status: 'FAILED' } });
      throw new AppError(
        session.kategori === 'VIDEO'
          ? 'Isi file tidak valid sebagai video MP4/MOV/WebM.'
          : 'Isi file tidak valid sebagai dokumen PDF.',
        400
      );
    }

    await storage.saveChunk(uploadId, chunkIndex, buf);

    const existingChunks = Array.isArray(session.uploadedChunks)
      ? (session.uploadedChunks as number[])
      : [];
    const updatedSet = new Set(existingChunks);
    updatedSet.add(chunkIndex);
    const updatedList = Array.from(updatedSet).sort((a, b) => a - b);

    await prisma.uploadSession.update({
      where: { uploadId },
      data: { uploadedChunks: updatedList },
    });

    res.json({
      uploadId,
      chunkIndex,
      uploadedChunks: updatedList,
      progress: Math.round((updatedList.length / session.totalChunks) * 100),
    });
  })
);

router.get(
  '/uploads/:uploadId/status',
  requirePermission('bukti.upload'),
  asyncHandler(async (req, res) => {
    const session = await prisma.uploadSession.findUnique({ where: { uploadId: String(req.params.uploadId) } });
    if (!session) throw new AppError('Sesi upload tidak ditemukan.', 404);
    const uploadedChunks = Array.isArray(session.uploadedChunks) ? (session.uploadedChunks as number[]) : [];
    res.json({
      uploadId: session.uploadId,
      status: session.status,
      totalChunks: session.totalChunks,
      uploadedChunks,
      progress: Math.round((uploadedChunks.length / session.totalChunks) * 100),
    });
  })
);

router.post(
  '/uploads/:uploadId/complete',
  requirePermission('bukti.upload'),
  asyncHandler(async (req, res) => {
    const uploadId = String(req.params.uploadId);
    const session = await prisma.uploadSession.findUnique({ where: { uploadId } });
    if (!session) throw new AppError('Sesi upload tidak ditemukan.', 404);
    if (session.status === 'COMPLETED') {
      throw new AppError('Upload ini sudah diselesaikan.', 409);
    }

    const uploadedChunks = Array.isArray(session.uploadedChunks) ? (session.uploadedChunks as number[]) : [];
    if (uploadedChunks.length < session.totalChunks) {
      throw new AppError(
        `Chunk belum lengkap (${uploadedChunks.length}/${session.totalChunks}). Lanjutkan upload terlebih dahulu.`,
        400
      );
    }

    const ext = path.extname(session.originalName).toLowerCase() || (session.kategori === 'VIDEO' ? '.mp4' : '.pdf');
    const subDir = session.kategori === 'VIDEO' ? 'videos' : 'pdfs';
    const assembled = await storage.assembleChunks(uploadId, session.totalChunks, subDir, ext);

    // Double check file integrity (aman untuk Local Disk maupun R2)
    const headStream = await storage.getReadStream(assembled.storageKey, 'bytes=0-15');
    const headChunks: Buffer[] = [];
    for await (const chunk of headStream.stream) {
      headChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const head = Buffer.concat(headChunks).subarray(0, 16);

    if (!validateMagicBytes(head, session.kategori)) {
      await storage.deleteFile(assembled.storageKey);
      await prisma.uploadSession.update({ where: { uploadId }, data: { status: 'FAILED' } });
      throw new AppError('Validasi integritas file gagal.', 400);
    }

    const fileRecord = await runTx(async (tx) => {
      await tx.uploadSession.update({
        where: { uploadId },
        data: { status: 'COMPLETED' },
      });
      return tx.buktiCctvFile.create({
        data: {
          buktiCctvId: session.buktiCctvId,
          kategori: session.kategori,
          subKategori: session.subKategori,
          originalName: session.originalName,
          storageKey: assembled.storageKey,
          storageDriver: storage.driver,
          mimeType: session.mimeType,
          fileSize: BigInt(assembled.size),
          checksumSha256: assembled.sha256,
          uploadStatus: 'COMPLETED',
        },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'UPLOAD_BUKTI_FILE',
        module: 'bukti_cctv',
        entityType: 'BuktiCctvFile',
        entityId: fileRecord.id,
        description: `Mengunggah ${session.kategori} "${session.originalName}" (${Math.round(assembled.size / 1024)} KB).`,
      },
      req
    );

    res.status(201).json({ data: fileRecord });
  })
);

// Upload cepat PDF/dokumen pendukung langsung
router.post(
  '/:id/documents',
  requirePermission('bukti.upload'),
  directPdfUpload.single('file'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!req.file) throw new AppError('File PDF wajib dipilih.', 400);
    if (!isAllowedPdf(req.file.mimetype, req.file.originalname) || !validateMagicBytes(req.file.buffer, 'DOKUMEN_PDF')) {
      throw new AppError('Dokumen pendukung wajib berupa file PDF valid.', 400);
    }

    const saved = await storage.saveBuffer(req.file.buffer, 'pdfs', '.pdf');
    const record = await prisma.buktiCctvFile.create({
      data: {
        buktiCctvId: id,
        kategori: 'DOKUMEN_PDF',
        subKategori: String(req.body.subKategori || 'Dokumen Pendukung'),
        originalName: sanitizeFileName(req.file.originalname),
        storageKey: saved.storageKey,
        storageDriver: storage.driver,
        mimeType: 'application/pdf',
        fileSize: BigInt(saved.size),
        checksumSha256: saved.sha256,
        uploadStatus: 'COMPLETED',
      },
    });

    res.status(201).json({ data: record });
  })
);

// Authenticated Streaming & Download
router.get(
  '/files/:fileId/stream',
  requirePermission('bukti.view'),
  asyncHandler(async (req, res) => {
    const fileId = Number(req.params.fileId);
    const file = await prisma.buktiCctvFile.findUnique({ where: { id: fileId } });
    if (!file || !(await storage.exists(file.storageKey))) {
      throw new AppError('File bukti tidak ditemukan di penyimpanan.', 404);
    }

    const range = req.headers.range;
    const result = await storage.getReadStream(file.storageKey, range);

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
  '/files/:fileId/download',
  requirePermission('bukti.view'),
  asyncHandler(async (req, res) => {
    const fileId = Number(req.params.fileId);
    const file = await prisma.buktiCctvFile.findUnique({ where: { id: fileId } });
    if (!file || !(await storage.exists(file.storageKey))) {
      throw new AppError('File bukti tidak ditemukan.', 404);
    }

    const result = await storage.getReadStream(file.storageKey);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFileName(file.originalName)}"`);
    res.setHeader('Content-Length', String(result.totalSize));
    result.stream.pipe(res);
  })
);

router.delete(
  '/files/:fileId',
  requirePermission('bukti.delete'),
  asyncHandler(async (req, res) => {
    const fileId = Number(req.params.fileId);
    const file = await prisma.buktiCctvFile.findUnique({ where: { id: fileId } });
    if (!file) throw new AppError('File tidak ditemukan.', 404);
    await prisma.buktiCctvFile.delete({ where: { id: fileId } });
    await storage.deleteFile(file.storageKey);
    res.json({ message: 'File bukti berhasil dihapus.' });
  })
);

// =============================
// PUBLIC SHARE TOKEN MANAGEMENT
// =============================

router.post(
  '/:id/share',
  requirePermission('bukti.share'),
  validateBody(shareCreateSchema),
  asyncHandler(async (req, res) => {
    const buktiCctvId = Number(req.params.id);
    const payload = req.body as z.infer<typeof shareCreateSchema>;

    const bukti = await prisma.buktiCctv.findFirst({ where: { id: buktiCctvId, deletedAt: null } });
    if (!bukti) throw new AppError('Bukti CCTV tidak ditemukan.', 404);

    const token = generateShareToken(24);
    const expiresAt = payload.expiresAt ? new Date(payload.expiresAt) : null;

    const share = await prisma.publicShareToken.create({
      data: {
        buktiCctvId,
        token,
        label: payload.label || 'Tautan Publik Bukti CCTV',
        allowDownload: payload.allowDownload,
        expiresAt: expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
        isActive: true,
        isRevoked: false,
        createdByNama: req.user!.fullName,
      },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'CREATE_PUBLIC_SHARE',
        module: 'bukti_cctv',
        entityType: 'PublicShareToken',
        entityId: share.id,
        description: `Membuat public share link untuk bukti ${bukti.kodeBukti}.`,
      },
      req
    );

    res.status(201).json({
      data: {
        ...share,
        shareUrl: `${env.publicAppUrl}/bukti/${share.token}`,
      },
    });
  })
);

router.patch(
  '/share/:tokenId',
  requirePermission('bukti.share'),
  validateBody(shareUpdateSchema),
  asyncHandler(async (req, res) => {
    const tokenId = Number(req.params.tokenId);
    const payload = req.body as z.infer<typeof shareUpdateSchema>;
    const share = await prisma.publicShareToken.update({
      where: { id: tokenId },
      data: {
        ...(payload.label !== undefined ? { label: payload.label } : {}),
        ...(payload.allowDownload !== undefined ? { allowDownload: payload.allowDownload } : {}),
        ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
        ...(payload.expiresAt !== undefined
          ? { expiresAt: payload.expiresAt ? new Date(payload.expiresAt) : null }
          : {}),
      },
    });
    res.json({ data: { ...share, shareUrl: `${env.publicAppUrl}/bukti/${share.token}` } });
  })
);

router.post(
  '/share/:tokenId/revoke',
  requirePermission('bukti.share'),
  asyncHandler(async (req, res) => {
    const tokenId = Number(req.params.tokenId);
    const share = await prisma.publicShareToken.update({
      where: { id: tokenId },
      data: { isRevoked: true, isActive: false, revokedAt: new Date() },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'REVOKE_PUBLIC_SHARE',
        module: 'bukti_cctv',
        entityType: 'PublicShareToken',
        entityId: share.id,
        description: `Mencabut akses public share link (ID #${share.id}).`,
      },
      req
    );

    res.json({ data: share });
  })
);

router.post(
  '/share/:tokenId/reactivate',
  requirePermission('bukti.share'),
  asyncHandler(async (req, res) => {
    const tokenId = Number(req.params.tokenId);
    const share = await prisma.publicShareToken.update({
      where: { id: tokenId },
      data: { isRevoked: false, isActive: true, revokedAt: null },
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'REACTIVATE_PUBLIC_SHARE',
        module: 'bukti_cctv',
        entityType: 'PublicShareToken',
        entityId: share.id,
        description: `Mengaktifkan kembali public share link (ID #${share.id}).`,
      },
      req
    );

    res.json({ data: { ...share, shareUrl: `${env.publicAppUrl}/bukti/${share.token}` } });
  })
);

router.get(
  '/share/:tokenId/logs',
  requirePermission('bukti.share'),
  asyncHandler(async (req, res) => {
    const tokenId = Number(req.params.tokenId);
    const logs = await prisma.publicShareAccessLog.findMany({
      where: { shareId: tokenId },
      orderBy: { accessedAt: 'desc' },
      take: 100,
    });
    res.json({ data: logs });
  })
);

router.delete(
  '/:id',
  requirePermission('bukti.delete'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.buktiCctv.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError('Bukti CCTV tidak ditemukan.', 404);

    await runTx(async (tx) => {
      await tx.buktiCctv.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.publicShareToken.updateMany({
        where: { buktiCctvId: id },
        data: { isActive: false, isRevoked: true, revokedAt: new Date() },
      });
    });

    await logActivity(
      {
        userNama: req.user!.fullName,
        action: 'DELETE_BUKTI_CCTV',
        module: 'bukti_cctv',
        entityType: 'BuktiCctv',
        entityId: existing.kodeBukti,
        description: `Menghapus bukti CCTV ${existing.kodeBukti} dan menonaktifkan tautan publik terkait.`,
      },
      req
    );

    res.json({ message: 'Bukti CCTV berhasil dihapus.' });
  })
);

export default router;
