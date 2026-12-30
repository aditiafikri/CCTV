import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { prisma } from '../config/prisma';
import { createApp } from '../app';

const app = createApp();

describe('API Health & Security Boundaries', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/health mengembalikan status ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.app).toContain('PO TAM');
  });

  it('endpoint internal menolak akses tanpa sesi login (401)', async () => {
    const endpoints = [
      '/api/dashboard/summary',
      '/api/armada',
      '/api/report-penumpang',
      '/api/maintenance-cctv',
      '/api/pelanggaran',
      '/api/bukti-cctv',
      '/api/okupansi',
      '/api/users',
    ];
    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('public share menolak token pendek/tidak valid dengan 404 tanpa membocorkan data internal', async () => {
    const res = await request(app).get('/api/public/bukti/abc');
    expect(res.status).toBe(404);
    expect(res.body.message).toBeDefined();
  });

  it('public share menolak token yang sudah di-revoke (403)', async () => {
    vi.spyOn(prisma.publicShareToken, 'findUnique').mockResolvedValueOnce({
      id: 99,
      buktiCctvId: 1,
      token: 'revoked-token-1234567890',
      label: null,
      isActive: false,
      isRevoked: true,
      allowDownload: false,
      expiresAt: null,
      accessCount: 0,
      lastAccessedAt: null,
      createdByNama: 'Admin',
      revokedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      buktiCctv: {
        deletedAt: null,
        armada: { platNomor: 'BM 7331 JU', namaArmada: 'CAM', jenisTrayek: 'AKDP' },
        katalogKelas: null,
        files: [],
      },
    } as never);

    const res = await request(app).get('/api/public/bukti/revoked-token-1234567890');
    expect(res.status).toBe(403);
    expect(res.body.data).toBeUndefined();
  });

  it('public share yang valid hanya mengembalikan field publik tanpa storageKey', async () => {
    vi.spyOn(prisma.publicShareToken, 'findUnique').mockResolvedValueOnce({
      id: 1,
      buktiCctvId: 10,
      token: 'valid-token-1234567890',
      label: 'Evaluasi',
      isActive: true,
      isRevoked: false,
      allowDownload: false,
      expiresAt: new Date(Date.now() + 86400000),
      accessCount: 2,
      lastAccessedAt: null,
      createdByNama: 'Operator',
      revokedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      buktiCctv: {
        id: 10,
        kodeBukti: 'BKT-TEST-001',
        judul: 'Bukti Uji',
        tanggalKejadian: new Date(Date.UTC(2026, 11, 5)),
        jamKejadian: '10:00',
        ruteLabel: 'Pekanbaru - Dumai',
        namaSopir: 'Rudi',
        catatan: 'Catatan publik',
        deletedAt: null,
        armada: { platNomor: 'BM 7331 JU', namaArmada: 'CAM (LAPARTA)', jenisTrayek: 'AKDP' },
        katalogKelas: null,
        files: [
          {
            id: 55,
            kategori: 'DOKUMEN_PDF',
            subKategori: 'Berita Acara',
            originalName: 'ba.pdf',
            mimeType: 'application/pdf',
            fileSize: BigInt(1024),
            storageKey: 'pdfs/secret-internal-path.pdf',
            createdAt: new Date(),
          },
        ],
      },
    } as never);
    vi.spyOn(prisma.publicShareToken, 'update').mockResolvedValueOnce({} as never);
    vi.spyOn(prisma.publicShareAccessLog, 'create').mockResolvedValueOnce({} as never);

    const res = await request(app).get('/api/public/bukti/valid-token-1234567890');
    expect(res.status).toBe(200);
    expect(res.body.data.kodeBukti).toBe('BKT-TEST-001');
    expect(res.body.data.allowDownload).toBe(false);
    expect(res.body.data.files[0].downloadUrl).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain('secret-internal-path');
  });
});
