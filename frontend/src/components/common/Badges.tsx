import React from 'react';
import { Badge } from '@/components/ui';
import { humanizeEnum } from '@/utils/format';

export const SeriBadge: React.FC<{ kodeSeri?: string | null; warna?: string | null }> = ({
  kodeSeri,
  warna,
}) => {
  if (!kodeSeri) return <span className="text-xs text-stone-400">-</span>;
  return (
    <span
      className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase text-white shadow-sm whitespace-nowrap"
      style={{ backgroundColor: warna || '#9A6B3F' }}
    >
      {kodeSeri}
    </span>
  );
};

export const StatusBadge: React.FC<{ status?: string | null }> = ({ status }) => {
  if (!status) return <Badge variant="neutral">-</Badge>;
  const map: Record<string, 'success' | 'warning' | 'danger' | 'neutral' | 'gold'> = {
    AKTIF: 'success',
    OKE: 'success',
    SELESAI: 'success',
    COMPLETE: 'success',
    NORMAL: 'success',
    MAINTENANCE: 'warning',
    PENDING: 'warning',
    PROSES: 'warning',
    SEDANG_DIPERIKSA: 'warning',
    MENUNGGU_SPAREPART: 'warning',
    MENUNGGU_JADWAL_VISIT: 'warning',
    MENUNGGU_KLARIFIKASI: 'warning',
    MENUNGGU_KEPUTUSAN: 'warning',
    NUMPANG_TRANSIT: 'gold',
    MANIFEST_BELUM_FIX: 'warning',
    PERLU_INVESTIGASI: 'warning',
    PERLU_PEMERIKSAAN: 'warning',
    ADA_PELANGGARAN: 'danger',
    INDIKASI_PELANGGARAN: 'danger',
    TIDAK_ADA_SJ: 'warning',
    TIDAK_ADA_CCTV: 'danger',
    BELUM_SELESAI: 'danger',
    NONAKTIF: 'neutral',
    BELUM_DIPERIKSA: 'neutral',
    TIDAK_ADA_KETERANGAN: 'neutral',
    PERJALANAN_OFF: 'neutral',
  };
  return <Badge variant={map[status] || 'neutral'}>{humanizeEnum(status)}</Badge>;
};

export const TrayekBadge: React.FC<{ jenis: 'AKDP' | 'AKAP' }> = ({ jenis }) => (
  <span
    className={
      jenis === 'AKAP'
        ? 'inline-flex items-center rounded-md bg-tam-brown-800 px-2 py-0.5 text-[10px] font-bold tracking-wider text-tam-gold-light'
        : 'inline-flex items-center rounded-md bg-tam-gold-soft border border-tam-gold/40 px-2 py-0.5 text-[10px] font-bold tracking-wider text-tam-bronze-dark'
    }
  >
    {jenis}
  </span>
);

export const TamLogo: React.FC<{ compact?: boolean; light?: boolean }> = ({ compact = false, light = false }) => (
  <div className="flex items-center gap-2.5 select-none">
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-tam-gold via-tam-bronze to-tam-brown-700 text-tam-brown-950 font-extrabold text-xs tracking-tighter shadow-md border border-tam-gold-light/50">
      TAM
    </div>
    {!compact && (
      <div className="leading-tight min-w-0">
        <div className={`text-sm font-extrabold tracking-tight truncate ${light ? 'text-white' : 'text-tam-brown-900'}`}>
          PO TAM CCTV
        </div>
        <div className={`text-[10px] font-medium truncate ${light ? 'text-tam-gold-light/85' : 'text-tam-muted'}`}>
          PT. Tunas Antarnusa Muda
        </div>
      </div>
    )}
  </div>
);
