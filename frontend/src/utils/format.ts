import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value?: string | Date | null): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toInputDate(value?: string | Date | null): string {
  if (!value) return new Date().toISOString().slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatSigned(val: number): string {
  if (val > 0) return `+${val}`;
  return String(val);
}

export const NAMA_BULAN = [
  { value: 0, label: 'Semua Bulan' },
  { value: 1, label: 'Januari' },
  { value: 2, label: 'Februari' },
  { value: 3, label: 'Maret' },
  { value: 4, label: 'April' },
  { value: 5, label: 'Mei' },
  { value: 6, label: 'Juni' },
  { value: 7, label: 'Juli' },
  { value: 8, label: 'Agustus' },
  { value: 9, label: 'September' },
  { value: 10, label: 'Oktober' },
  { value: 11, label: 'November' },
  { value: 12, label: 'Desember' },
];

export const STATUS_REPORT_OPTIONS = [
  { value: 'BELUM_DIPERIKSA', label: 'Belum Diperiksa' },
  { value: 'SEDANG_DIPERIKSA', label: 'Sedang Diperiksa' },
  { value: 'OKE', label: 'Oke' },
  { value: 'NUMPANG_TRANSIT', label: 'Numpang & Transit' },
  { value: 'TIDAK_ADA_SJ', label: 'Tidak Ada SJ' },
  { value: 'TIDAK_ADA_CCTV', label: 'Tidak Ada CCTV' },
  { value: 'MANIFEST_BELUM_FIX', label: 'Manifest Belum Fix' },
  { value: 'TIDAK_ADA_KETERANGAN', label: 'Tidak Ada Keterangan' },
  { value: 'PERLU_INVESTIGASI', label: 'Perlu Investigasi' },
  { value: 'ADA_PELANGGARAN', label: 'Ada Pelanggaran' },
  { value: 'PERJALANAN_OFF', label: 'Perjalanan Off' },
  { value: 'SELESAI', label: 'Selesai' },
];

export const STATUS_MAINTENANCE_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'PROSES', label: 'Proses' },
  { value: 'MENUNGGU_SPAREPART', label: 'Menunggu Sparepart' },
  { value: 'MENUNGGU_JADWAL_VISIT', label: 'Menunggu Jadwal Visit' },
  { value: 'COMPLETE', label: 'Complete' },
];

export const STATUS_PELANGGARAN_OPTIONS = [
  { value: 'BELUM_SELESAI', label: 'Belum Selesai' },
  { value: 'PROSES', label: 'Proses' },
  { value: 'MENUNGGU_KLARIFIKASI', label: 'Menunggu Klarifikasi' },
  { value: 'MENUNGGU_KEPUTUSAN', label: 'Menunggu Keputusan' },
  { value: 'SELESAI', label: 'Selesai' },
];

export function humanizeEnum(val?: string | null): string {
  if (!val) return '-';
  return val
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
