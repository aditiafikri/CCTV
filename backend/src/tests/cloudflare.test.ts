import { describe, it, expect } from 'vitest';
import bcrypt from 'bcryptjs';
import type { Response } from 'express';
import { hashPassword, verifyPassword } from '../utils/password';
import { createTamPdf, drawTamLetterhead, drawBorderedTable, finalizeTamPdf } from '../utils/pdfReport';

describe('Cloudflare Workers Compatibility Helpers', () => {
  it('hashPassword menghasilkan hash PBKDF2-SHA256 valid dan menolak password salah', async () => {
    const hash = await hashPassword('Tam@2026!');
    expect(hash.startsWith('pbkdf2$100000$')).toBe(true);
    expect(await verifyPassword('Tam@2026!', hash)).toBe(true);
    expect(await verifyPassword('Salah@123', hash)).toBe(false);
  });

  it('verifyPassword tetap kompatibel dengan hash bcryptjs lama (MySQL lokal)', async () => {
    const bcryptHash = await bcrypt.hash('LegacyPass123!', 4);
    expect(await verifyPassword('LegacyPass123!', bcryptHash)).toBe(true);
    expect(await verifyPassword('WrongPass', bcryptHash)).toBe(false);
  });

  it('pdfReport (pdf-lib) menghasilkan dokumen PDF valid (%PDF-) tanpa filesystem', async () => {
    const headers: Record<string, string> = {};
    let sentBuffer: Buffer | null = null;
    const mockRes = {
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
      send(body: Buffer) {
        sentBuffer = body;
      },
    } as unknown as Response;

    const ctx = await createTamPdf(mockRes, { filename: 'uji-cf.pdf', layout: 'portrait' });
    const y = drawTamLetterhead(ctx, {
      title: 'LAPORAN UJI — AKDP & AKAP',
      subtitle: 'PERIODE • DESEMBER 2026 ≠ KOSONG',
    });
    drawBorderedTable(ctx, {
      y,
      columns: [
        { label: 'Plat', w: 120, align: 'left' },
        { label: 'CCTV', w: 80, align: 'center' },
      ],
      rows: [['BM 7331 JU', { text: '+2', fillColor: '#FEE2E2', textColor: '#991B1B', bold: true }]],
      footerRow: ['TOTAL', '2'],
    });
    await finalizeTamPdf(ctx);

    expect(headers['Content-Type']).toBe('application/pdf');
    expect(sentBuffer).not.toBeNull();
    expect(sentBuffer!.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
