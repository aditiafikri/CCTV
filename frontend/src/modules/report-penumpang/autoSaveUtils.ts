import { TOKEN_KEY } from '@/services/api';

export interface ReportGridHandle {
  flushSave: () => Promise<void>;
}

/**
 * Konversi angka bulat non-negatif yang aman untuk auto-save saat user masih mengetik.
 * String kosong / belum valid akan dikirim sebagai null sehingga tidak memicu error validasi Zod.
 */
export function toPayloadNonNegInt(val: string): number | null {
  const trimmed = val.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.floor(n));
}

/**
 * Konversi angka bulat bertanda (bisa negatif) yang aman untuk auto-save.
 */
export function toPayloadSignedInt(val: string): number | null {
  const trimmed = val.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

/**
 * Simpan perubahan terakhir menggunakan fetch keepalive agar request tetap terkirim
 * walau komponen di-unmount atau tab/halaman browser ditutup/berpindah.
 */
export async function postDailySheetKeepalive(payload: Record<string, unknown>): Promise<void> {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
  const token = localStorage.getItem(TOKEN_KEY);
  const body = JSON.stringify(payload);
  await fetch(`${baseUrl}/report-penumpang/daily-sheet/save`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: 'include',
    keepalive: body.length < 60000,
    body,
  });
}
