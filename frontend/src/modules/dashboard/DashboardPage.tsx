import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bus,
  ClipboardCheck,
  Wrench,
  ShieldAlert,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RefreshCw,
  ArrowRight,
  Video,
  BarChart3,
  TrendingUp,
  Layers,
  PowerOff,
  Hourglass,
  FileWarning,
  ShieldCheck,
  Sparkles,
  Upload,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { api, getApiError } from '@/services/api';
import { ActivityLog } from '@/types';
import { Card, Button, Skeleton } from '@/components/ui';
import { cn, formatDateTime } from '@/utils/format';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';

interface DashboardSummary {
  tahun: number;
  statistikArmada: {
    totalAkdp: number;
    totalAkap: number;
    totalSeluruh: number;
    aktif: number;
    maintenance: number;
    nonaktif: number;
  };
  statistikReport: {
    totalTripAkdp: number;
    totalTripAkap: number;
    sudahDimonitoring: number;
    belumDimonitoring: number;
    selisihPenumpang: number;
    indikasiPelanggaran: number;
  };
  statistikMaintenance: {
    cctvBermasalah: number;
    pending: number;
    dalamProses: number;
    selesai: number;
    armadaNormal: number;
  };
  statistikPelanggaran: {
    total: number;
    akdp: number;
    akap: number;
    dalamProses: number;
    belumSelesai: number;
    selesai: number;
  };
  grafik: {
    penumpangBulanan: { bulan: string; cctv: number; manifest: number; loket: number }[];
    pelanggaranBulanan: { bulan: string; akdp: number; akap: number; total: number }[];
    maintenance: { jenis: string; jumlah: number }[];
    tripPerTrayek: { trayek: string; jenis: string; jumlahTrip: number }[];
  };
  aktivitasTerbaru: ActivityLog[];
}

const PIE_COLORS = ['#2563EB', '#0EA5E9', '#142D50', '#6366F1', '#06B6D4', '#3B82F6'];

const CHART_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#0D1E36',
  border: '1px solid rgba(14, 165, 233, 0.45)',
  borderRadius: '12px',
  color: '#F0F9FF',
  fontSize: '12px',
  boxShadow: '0 10px 25px -5px rgba(7, 18, 34, 0.35)',
};

const CHART_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: '#7DD3FC',
  fontWeight: 700,
  marginBottom: '4px',
};

const CHART_TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: '#F0F9FF',
  padding: '1px 0',
};

function formatWibClock(d: Date): { time: string; date: string } {
  const time = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(d);
  const date = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
  return { time, date };
}

function getGreeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date())
  );
  if (hour < 11) return 'Selamat Pagi';
  if (hour < 15) return 'Selamat Siang';
  if (hour < 19) return 'Selamat Sore';
  return 'Selamat Malam';
}

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.round((part / total) * 100));
}

type KpiTone = 'brown' | 'gold' | 'green' | 'amber' | 'red' | 'slate';

const TONE_MAP: Record<KpiTone, { accent: string; value: string; iconBg: string; dot: string }> = {
  brown: {
    accent: 'border-t-tam-brown-800',
    value: 'text-tam-brown-900',
    iconBg: 'bg-tam-brown-800/10 text-tam-brown-800',
    dot: 'bg-tam-brown-800',
  },
  gold: {
    accent: 'border-t-tam-gold',
    value: 'text-tam-bronze-dark',
    iconBg: 'bg-tam-gold-soft text-tam-bronze-dark',
    dot: 'bg-tam-gold',
  },
  green: {
    accent: 'border-t-emerald-600',
    value: 'text-emerald-700',
    iconBg: 'bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-500',
  },
  amber: {
    accent: 'border-t-amber-500',
    value: 'text-amber-700',
    iconBg: 'bg-amber-50 text-amber-700',
    dot: 'bg-amber-500',
  },
  red: {
    accent: 'border-t-red-600',
    value: 'text-red-700',
    iconBg: 'bg-red-50 text-red-700',
    dot: 'bg-red-600',
  },
  slate: {
    accent: 'border-t-stone-400',
    value: 'text-stone-700',
    iconBg: 'bg-stone-100 text-stone-600',
    dot: 'bg-stone-400',
  },
};

const KpiCard: React.FC<{
  label: string;
  value: number;
  tone?: KpiTone;
  icon: React.FC<{ className?: string }>;
  subtext?: string;
  to?: string;
  alert?: boolean;
  onNavigate?: (to: string) => void;
}> = ({ label, value, tone = 'brown', icon: Icon, subtext, to, alert, onNavigate }) => {
  const style = TONE_MAP[tone];
  const clickable = Boolean(to && onNavigate);

  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={() => to && onNavigate?.(to)}
      className={cn(
        'group relative text-left w-full rounded-2xl bg-white border border-tam-sand border-t-[3px] p-3.5 shadow-card transition-all duration-200',
        style.accent,
        clickable
          ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-elevated hover:border-tam-gold/70 focus:outline-none focus:ring-2 focus:ring-tam-gold/40'
          : 'cursor-default'
      )}
    >
      {alert && value > 0 && (
        <span className="absolute top-2.5 right-2.5 flex h-2 w-2">
          <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-75', style.dot)} />
          <span className={cn('relative inline-flex h-2 w-2 rounded-full', style.dot)} />
        </span>
      )}
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold text-tam-muted leading-snug">{label}</span>
        <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-110', style.iconBg)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className={cn('text-2xl font-extrabold mt-2 tabular-nums leading-none', style.value)}>
        {value.toLocaleString('id-ID')}
      </div>
      {subtext && (
        <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] font-medium text-stone-500">
          <span className="truncate">{subtext}</span>
          {clickable && (
            <ArrowRight className="h-3 w-3 shrink-0 opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0 text-tam-bronze" />
          )}
        </div>
      )}
    </button>
  );
};

const MiniProgressBar: React.FC<{ percent: number; colorClass: string }> = ({ percent, colorClass }) => (
  <div className="h-1.5 w-20 sm:w-24 rounded-full bg-tam-sand/70 overflow-hidden">
    <div className={cn('h-full rounded-full transition-all duration-500', colorClass)} style={{ width: `${percent}%` }} />
  </div>
);

export const DashboardPage: React.FC = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();

  const [tahun, setTahun] = useState(new Date().getFullYear());
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const liveClock = useMemo(() => formatWibClock(now), [now]);

  const fetchData = async (yr: number) => {
    setLoading(true);
    try {
      const res = await api.get<DashboardSummary>('/dashboard/summary', { params: { tahun: yr } });
      setData(res.data);
    } catch (err) {
      toast.error(getApiError(err, 'Gagal memuat ringkasan dashboard.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(tahun);
  }, [tahun]);

  const metrics = useMemo(() => {
    if (!data) return null;
    const totalTrips = data.statistikReport.sudahDimonitoring + data.statistikReport.belumDimonitoring;
    const totalCctvTahun = data.grafik.penumpangBulanan.reduce((acc, m) => acc + (m.cctv || 0), 0);
    const totalManifestTahun = data.grafik.penumpangBulanan.reduce((acc, m) => acc + (m.manifest || 0), 0);
    const totalPelanggaranTahun = data.grafik.pelanggaranBulanan.reduce((acc, m) => acc + (m.total || 0), 0);

    return {
      armadaAktifPct: pct(data.statistikArmada.aktif, data.statistikArmada.totalSeluruh),
      monitoringPct: pct(data.statistikReport.sudahDimonitoring, totalTrips),
      cctvSehatPct: pct(data.statistikMaintenance.armadaNormal, data.statistikArmada.totalSeluruh),
      pelanggaranSelesaiPct: pct(data.statistikPelanggaran.selesai, data.statistikPelanggaran.total),
      totalCctvTahun,
      totalManifestTahun,
      deltaCctvManifest: totalCctvTahun - totalManifestTahun,
      totalPelanggaranTahun,
    };
  }, [data]);

  const quickActions = useMemo(
    () =>
      [
        { label: 'Report AKDP', to: '/report-penumpang?tab=AKDP', icon: ClipboardCheck, perm: 'report.view' },
        { label: 'Report AKAP', to: '/report-penumpang?tab=AKAP', icon: ClipboardCheck, perm: 'report.view' },
        { label: 'Data Armada', to: '/armada', icon: Bus, perm: 'armada.view' },
        { label: 'Maintenance CCTV', to: '/maintenance-cctv', icon: Wrench, perm: 'maintenance.view' },
        { label: 'Rekap Pelanggaran', to: '/pelanggaran', icon: ShieldAlert, perm: 'pelanggaran.view' },
        { label: 'Upload Bukti CCTV', to: '/bukti-cctv', icon: Video, perm: 'bukti.view' },
        { label: 'Laporan Okupansi', to: '/okupansi', icon: BarChart3, perm: 'okupansi.view' },
      ].filter((a) => hasPermission(a.perm)),
    [hasPermission]
  );

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!data || !metrics) return null;

  return (
    <div className="space-y-6">
      {/* HERO WELCOME & COMMAND BANNER */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B192C] via-[#153564] to-[#1D4ED8] border border-sky-400/25 p-5 sm:p-6 text-white shadow-elevated">
        {/* Decorative glows & faint logo watermark */}
        <div className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-blue-500/25 blur-3xl" />
        <img
          src="/tam-logo.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-6 -bottom-10 h-56 w-56 object-contain opacity-[0.08] brightness-0 invert"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            <div className="hidden sm:flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-lg ring-4 ring-white/15 overflow-hidden mt-1">
              <img src="/tam-logo.png" alt="Logo PO TAM" className="h-full w-full object-contain" />
            </div>
            <div className="space-y-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[10px] font-bold tracking-wide text-sky-100 backdrop-blur-sm">
                <Sparkles className="h-3 w-3 text-sky-300" />
                {liveClock.date} • Pusat Kendali Operasional
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-tight">
                {getGreeting()}, <span className="text-sky-200">{user?.fullName || 'Operator'}</span>
              </h2>
              <p className="text-xs sm:text-sm text-sky-100/80 max-w-2xl leading-relaxed">
                Sistem Monitoring CCTV Armada AKDP &amp; AKAP PT. Tunas Antarnusa Muda secara real-time.
              </p>

              {/* Live Health Summary Chips */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="inline-flex items-center gap-2 rounded-xl bg-white/[0.09] border border-white/15 px-3 py-1.5 text-xs backdrop-blur-sm">
                  <Bus className="h-3.5 w-3.5 text-emerald-300" />
                  <span className="text-sky-100/85">Armada Aktif</span>
                  <strong className="text-white tabular-nums">
                    {data.statistikArmada.aktif}/{data.statistikArmada.totalSeluruh}
                  </strong>
                  <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                    {metrics.armadaAktifPct}%
                  </span>
                </div>

                <div className="inline-flex items-center gap-2 rounded-xl bg-white/[0.09] border border-white/15 px-3 py-1.5 text-xs backdrop-blur-sm">
                  <ClipboardCheck className="h-3.5 w-3.5 text-sky-300" />
                  <span className="text-sky-100/85">Monitoring</span>
                  <strong className="text-sky-200 tabular-nums">{metrics.monitoringPct}%</strong>
                </div>

                <div className="inline-flex items-center gap-2 rounded-xl bg-white/[0.09] border border-white/15 px-3 py-1.5 text-xs backdrop-blur-sm">
                  <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
                  <span className="text-sky-100/85">CCTV Sehat</span>
                  <strong className="text-white tabular-nums">
                    {data.statistikMaintenance.armadaNormal}/{data.statistikArmada.totalSeluruh}
                  </strong>
                  <span className="rounded bg-cyan-500/25 px-1.5 py-0.5 text-[10px] font-bold text-cyan-100">
                    {metrics.cctvSehatPct}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Live Clock Card + Controls */}
          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 px-4 py-2.5 text-left lg:text-right min-w-[164px]">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                LIVE TIME
              </div>
              <div className="text-2xl font-extrabold font-mono tracking-wider text-white tabular-nums leading-tight mt-0.5">
                {liveClock.time}
              </div>
              <div className="text-[10px] text-sky-100/75 mt-0.5">
                WIB • Real-Time Database
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={tahun}
                onChange={(e) => setTahun(Number(e.target.value))}
                aria-label="Pilih tahun data dashboard"
                className="rounded-xl border border-white/25 bg-[#0B192C]/65 px-3 py-2 text-xs font-bold text-sky-100 focus:border-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-400/30 cursor-pointer"
              >
                {[2024, 2025, 2026, 2027].map((y) => (
                  <option key={y} value={y} className="bg-[#0D1E36] text-white">
                    Tahun {y}
                  </option>
                ))}
              </select>
              <Button
                variant="gold"
                size="sm"
                onClick={() => fetchData(tahun)}
                loading={loading}
                className="rounded-xl px-3.5 py-2 border-white/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Segarkan
              </Button>
            </div>
          </div>
        </div>

        {/* Interactive Quick Actions Strip */}
        {quickActions.length > 0 && (
          <div className="relative mt-5 pt-4 border-t border-white/15 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200/80 mr-1">
              Akses Cepat:
            </span>
            {quickActions.map((qa) => {
              const Icon = qa.icon;
              return (
                <button
                  key={qa.label}
                  type="button"
                  onClick={() => navigate(qa.to)}
                  className="group inline-flex items-center gap-1.5 rounded-lg bg-white/[0.08] hover:bg-white hover:text-tam-brown-900 border border-white/15 hover:border-white px-2.5 py-1.5 text-[11px] font-semibold text-sky-50 transition-all"
                >
                  <Icon className="h-3.5 w-3.5 text-sky-300 group-hover:text-tam-bronze transition-colors" />
                  <span>{qa.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 1. STATISTIK ARMADA */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-tam-brown-900">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-tam-gold-soft text-tam-bronze">
              <Bus className="h-3.5 w-3.5" />
            </span>
            <span>1. Statistik Armada</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-tam-muted">
            <div className="hidden sm:flex items-center gap-2">
              <span>Aktif {metrics.armadaAktifPct}%</span>
              <MiniProgressBar percent={metrics.armadaAktifPct} colorClass="bg-emerald-500" />
            </div>
            {hasPermission('armada.view') && (
              <button
                type="button"
                onClick={() => navigate('/armada')}
                className="inline-flex items-center gap-1 font-semibold text-tam-bronze hover:text-tam-brown-900 hover:underline transition"
              >
                Kelola Armada <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiCard label="Total Armada AKDP" value={data.statistikArmada.totalAkdp} tone="gold" icon={Bus} subtext="Trayek PKU - Dumai" to="/armada?tab=AKDP" onNavigate={navigate} />
          <KpiCard label="Total Armada AKAP" value={data.statistikArmada.totalAkap} tone="brown" icon={Bus} subtext="Sukabumi / Bandung" to="/armada?tab=AKAP" onNavigate={navigate} />
          <KpiCard label="Total Seluruh Armada" value={data.statistikArmada.totalSeluruh} tone="brown" icon={Layers} subtext="Master armada aktif" to="/armada" onNavigate={navigate} />
          <KpiCard label="Armada Aktif" value={data.statistikArmada.aktif} tone="green" icon={CheckCircle2} subtext={`${metrics.armadaAktifPct}% siap operasi`} to="/armada" onNavigate={navigate} />
          <KpiCard label="Armada Maintenance" value={data.statistikArmada.maintenance} tone="amber" icon={Wrench} subtext="Dalam perbaikan" to="/maintenance-cctv" onNavigate={navigate} alert />
          <KpiCard label="Armada Nonaktif" value={data.statistikArmada.nonaktif} tone="slate" icon={PowerOff} subtext="Tidak beroperasi" to="/armada" onNavigate={navigate} />
        </div>
      </section>

      {/* 2. STATISTIK REPORT PENUMPANG */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-tam-brown-900">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-tam-gold-soft text-tam-bronze">
              <ClipboardCheck className="h-3.5 w-3.5" />
            </span>
            <span>2. Statistik Report Penumpang</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-tam-muted">
            <div className="hidden sm:flex items-center gap-2">
              <span>Cakupan {metrics.monitoringPct}%</span>
              <MiniProgressBar percent={metrics.monitoringPct} colorClass="bg-tam-gold" />
            </div>
            {hasPermission('report.view') && (
              <button
                type="button"
                onClick={() => navigate('/report-penumpang')}
                className="inline-flex items-center gap-1 font-semibold text-tam-bronze hover:text-tam-brown-900 hover:underline transition"
              >
                Buka Report <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiCard label="Total Trip AKDP" value={data.statistikReport.totalTripAkdp} tone="gold" icon={ClipboardCheck} subtext={`Tahun ${tahun}`} to="/report-penumpang?tab=AKDP" onNavigate={navigate} />
          <KpiCard label="Total Trip AKAP" value={data.statistikReport.totalTripAkap} tone="brown" icon={ClipboardCheck} subtext={`Tahun ${tahun}`} to="/report-penumpang?tab=AKAP" onNavigate={navigate} />
          <KpiCard label="Sudah Dimonitoring" value={data.statistikReport.sudahDimonitoring} tone="green" icon={CheckCircle2} subtext={`${metrics.monitoringPct}% selesai`} to="/report-penumpang" onNavigate={navigate} />
          <KpiCard label="Belum Dimonitoring" value={data.statistikReport.belumDimonitoring} tone="slate" icon={Hourglass} subtext="Perlu diperiksa" to="/report-penumpang" onNavigate={navigate} />
          <KpiCard label="Selisih Penumpang" value={data.statistikReport.selisihPenumpang} tone="amber" icon={AlertTriangle} subtext="Perlu verifikasi" to="/report-penumpang" onNavigate={navigate} alert />
          <KpiCard label="Indikasi Pelanggaran" value={data.statistikReport.indikasiPelanggaran} tone="red" icon={FileWarning} subtext="Prioritas tinggi" to="/report-penumpang" onNavigate={navigate} alert />
        </div>
      </section>

      {/* 3 & 4. STATISTIK MAINTENANCE CCTV & PELANGGARAN */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card className="p-4 sm:p-5 space-y-3.5 rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-tam-brown-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <Wrench className="h-3.5 w-3.5" />
              </span>
              <span>3. Statistik Maintenance CCTV</span>
            </div>
            <div className="flex items-center gap-2.5 text-[11px] text-tam-muted">
              <div className="hidden sm:flex items-center gap-1.5">
                <span>Normal {metrics.cctvSehatPct}%</span>
                <MiniProgressBar percent={metrics.cctvSehatPct} colorClass="bg-emerald-500" />
              </div>
              {hasPermission('maintenance.view') && (
                <button
                  type="button"
                  onClick={() => navigate('/maintenance-cctv')}
                  className="inline-flex items-center gap-1 font-semibold text-tam-bronze hover:underline"
                >
                  Lihat Detail <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <KpiCard label="CCTV Bermasalah" value={data.statistikMaintenance.cctvBermasalah} tone="red" icon={AlertTriangle} subtext="Antrean aktif" to="/maintenance-cctv" onNavigate={navigate} alert />
            <KpiCard label="Maintenance Pending" value={data.statistikMaintenance.pending} tone="amber" icon={Hourglass} subtext="Menunggu teknisi" to="/maintenance-cctv" onNavigate={navigate} />
            <KpiCard label="Dalam Proses" value={data.statistikMaintenance.dalamProses} tone="gold" icon={Wrench} subtext="Sedang ditangani" to="/maintenance-cctv" onNavigate={navigate} />
            <KpiCard label="Maintenance Selesai" value={data.statistikMaintenance.selesai} tone="green" icon={CheckCircle2} subtext="Terverifikasi" to="/maintenance-cctv" onNavigate={navigate} />
            <KpiCard label="Armada CCTV Normal" value={data.statistikMaintenance.armadaNormal} tone="green" icon={ShieldCheck} subtext={`${metrics.cctvSehatPct}% armada`} to="/armada" onNavigate={navigate} />
          </div>
        </Card>

        <Card className="p-4 sm:p-5 space-y-3.5 rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-tam-brown-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-red-50 text-red-700">
                <ShieldAlert className="h-3.5 w-3.5" />
              </span>
              <span>4. Statistik Pelanggaran</span>
            </div>
            <div className="flex items-center gap-2.5 text-[11px] text-tam-muted">
              <div className="hidden sm:flex items-center gap-1.5">
                <span>Selesai {metrics.pelanggaranSelesaiPct}%</span>
                <MiniProgressBar percent={metrics.pelanggaranSelesaiPct} colorClass="bg-emerald-500" />
              </div>
              {hasPermission('pelanggaran.view') && (
                <button
                  type="button"
                  onClick={() => navigate('/pelanggaran')}
                  className="inline-flex items-center gap-1 font-semibold text-tam-bronze hover:underline"
                >
                  Lihat Detail <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <KpiCard label="Total Pelanggaran" value={data.statistikPelanggaran.total} tone="red" icon={ShieldAlert} subtext={`Kasus tahun ${tahun}`} to="/pelanggaran" onNavigate={navigate} />
            <KpiCard label="Pelanggaran AKDP" value={data.statistikPelanggaran.akdp} tone="gold" icon={Bus} subtext="Unit AKDP" to="/pelanggaran?tab=AKDP" onNavigate={navigate} />
            <KpiCard label="Pelanggaran AKAP" value={data.statistikPelanggaran.akap} tone="brown" icon={Bus} subtext="Unit AKAP" to="/pelanggaran?tab=AKAP" onNavigate={navigate} />
            <KpiCard label="Dalam Proses" value={data.statistikPelanggaran.dalamProses} tone="amber" icon={Clock} subtext="Tindak lanjut" to="/pelanggaran" onNavigate={navigate} alert />
            <KpiCard label="Belum Selesai" value={data.statistikPelanggaran.belumSelesai} tone="red" icon={FileWarning} subtext="Perlu keputusan" to="/pelanggaran" onNavigate={navigate} alert />
            <KpiCard label="Selesai" value={data.statistikPelanggaran.selesai} tone="green" icon={CheckCircle2} subtext={`${metrics.pelanggaranSelesaiPct}% tuntas`} to="/pelanggaran" onNavigate={navigate} />
          </div>
        </Card>
      </div>

      {/* 5. GRAFIK DASHBOARD */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4 sm:p-5 rounded-2xl">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-tam-brown-900">Jumlah Penumpang Berdasarkan CCTV ({tahun})</h3>
              <p className="text-[11px] text-tam-muted mt-0.5">Total penumpang hasil pengamatan CCTV per bulan.</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-tam-gold-soft border border-tam-gold/40 px-2.5 py-1 text-[11px] font-bold text-tam-bronze-dark whitespace-nowrap">
              <TrendingUp className="h-3 w-3" />
              {metrics.totalCctvTahun.toLocaleString('id-ID')} pnp
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.grafik.penumpangBulanan}>
                <defs>
                  <linearGradient id="cctvAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE5F0" vertical={false} />
                <XAxis dataKey="bulan" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelStyle={CHART_TOOLTIP_LABEL_STYLE} itemStyle={CHART_TOOLTIP_ITEM_STYLE} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="cctv"
                  name="Penumpang CCTV"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fill="url(#cctvAreaGrad)"
                  activeDot={{ r: 5, fill: '#0EA5E9', stroke: '#0D1E36', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 rounded-2xl">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-tam-brown-900">Perbandingan Manifest vs CCTV ({tahun})</h3>
              <p className="text-[11px] text-tam-muted mt-0.5">Identifikasi kesenjangan pencatatan manifest per bulan.</p>
            </div>
            <span
              className={cn(
                'rounded-full border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap tabular-nums',
                metrics.deltaCctvManifest === 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : metrics.deltaCctvManifest > 0
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              )}
            >
              Selisih: {metrics.deltaCctvManifest > 0 ? `+${metrics.deltaCctvManifest}` : metrics.deltaCctvManifest}
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.grafik.penumpangBulanan}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE5F0" vertical={false} />
                <XAxis dataKey="bulan" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelStyle={CHART_TOOLTIP_LABEL_STYLE} itemStyle={CHART_TOOLTIP_ITEM_STYLE} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="manifest" name="Manifest" fill="#142D50" radius={[5, 5, 0, 0]} />
                <Bar dataKey="cctv" name="CCTV" fill="#0EA5E9" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 rounded-2xl">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-tam-brown-900">Jumlah Pelanggaran Bulanan ({tahun})</h3>
              <p className="text-[11px] text-tam-muted mt-0.5">Distribusi kasus pelanggaran AKDP dan AKAP.</p>
            </div>
            <span className="rounded-full bg-red-50 border border-red-200 px-2.5 py-1 text-[11px] font-bold text-red-700 whitespace-nowrap tabular-nums">
              {metrics.totalPelanggaranTahun} kasus
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.grafik.pelanggaranBulanan}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE5F0" vertical={false} />
                <XAxis dataKey="bulan" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelStyle={CHART_TOOLTIP_LABEL_STYLE} itemStyle={CHART_TOOLTIP_ITEM_STYLE} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="akdp" name="AKDP" stackId="a" fill="#0EA5E9" />
                <Bar dataKey="akap" name="AKAP" stackId="a" fill="#E11D48" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 rounded-2xl">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-tam-brown-900">Sebaran Masalah Maintenance CCTV Aktif</h3>
              <p className="text-[11px] text-tam-muted mt-0.5">Komposisi jenis kerusakan unit CCTV yang belum diarsipkan.</p>
            </div>
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-bold text-amber-800 whitespace-nowrap tabular-nums">
              {data.statistikMaintenance.cctvBermasalah} aktif
            </span>
          </div>
          <div className="h-64">
            {data.grafik.maintenance.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <p className="text-xs font-semibold text-tam-brown-900">Seluruh armada CCTV saat ini normal.</p>
                <p className="text-[11px] text-tam-muted">Tidak ada antrean kerusakan yang aktif.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 h-full items-center gap-2">
                <div className="sm:col-span-7 h-56 sm:h-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.grafik.maintenance}
                        dataKey="jumlah"
                        nameKey="jenis"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        {data.grafik.maintenance.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelStyle={CHART_TOOLTIP_LABEL_STYLE} itemStyle={CHART_TOOLTIP_ITEM_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="sm:col-span-5 space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {data.grafik.maintenance.map((item, idx) => (
                    <div
                      key={item.jenis}
                      className="flex items-center justify-between gap-2 rounded-lg bg-tam-canvas/70 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        />
                        <span className="truncate font-medium text-stone-700">{item.jenis}</span>
                      </div>
                      <strong className="tabular-nums text-tam-brown-900">{item.jumlah}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* TRIP PER TRAYEK + AKTIVITAS TERBARU TIMELINE */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="p-4 sm:p-5 lg:col-span-2 rounded-2xl">
          <h3 className="text-sm font-extrabold text-tam-brown-900 mb-0.5">Jumlah Trip per Trayek</h3>
          <p className="text-[11px] text-tam-muted mb-4">Perbandingan volume monitoring antar rute AKDP &amp; AKAP.</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.grafik.tripPerTrayek} layout="vertical">
                <defs>
                  <linearGradient id="tripBarGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#142D50" />
                    <stop offset="100%" stopColor="#0EA5E9" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE5F0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="trayek" width={98} tick={{ fontSize: 10, fill: '#0D1E36', fontWeight: 600 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelStyle={CHART_TOOLTIP_LABEL_STYLE} itemStyle={CHART_TOOLTIP_ITEM_STYLE} />
                <Bar dataKey="jumlahTrip" name="Jumlah Trip" fill="url(#tripBarGrad)" radius={[0, 6, 6, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 lg:col-span-3 rounded-2xl flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-tam-gold-soft text-tam-bronze">
                <Activity className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-tam-brown-900 leading-tight">Aktivitas Terbaru</h3>
                <p className="text-[10px] text-tam-muted">15 kejadian terakhir dalam sistem</p>
              </div>
            </div>
            {hasPermission('logs.view') && (
              <button
                type="button"
                onClick={() => navigate('/activity-logs')}
                className="inline-flex items-center gap-1 rounded-lg border border-tam-sand bg-tam-canvas px-2.5 py-1 text-[11px] font-semibold text-tam-brown-800 hover:border-tam-bronze hover:bg-tam-gold-soft/50 transition"
              >
                Lihat Log Lengkap <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="relative max-h-72 overflow-y-auto pr-2">
            {data.aktivitasTerbaru.length === 0 ? (
              <p className="py-12 text-center text-xs text-tam-muted">Belum ada aktivitas tercatat.</p>
            ) : (
              <div className="relative space-y-3 before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-tam-sand">
                {data.aktivitasTerbaru.map((act) => {
                  const action = act.action.toUpperCase();
                  let iconEl = <Clock className="h-3.5 w-3.5 text-tam-bronze" />;
                  let badgeBg = 'bg-tam-gold-soft ring-tam-gold/30';

                  if (action.includes('PELANGGARAN')) {
                    iconEl = <AlertTriangle className="h-3.5 w-3.5 text-red-600" />;
                    badgeBg = 'bg-red-50 ring-red-200';
                  } else if (action.includes('DELETE') || action.includes('REVOKE')) {
                    iconEl = <Trash2 className="h-3.5 w-3.5 text-rose-600" />;
                    badgeBg = 'bg-rose-50 ring-rose-200';
                  } else if (action.includes('ARCHIVE') || action.includes('COMPLETE')) {
                    iconEl = <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />;
                    badgeBg = 'bg-emerald-50 ring-emerald-200';
                  } else if (action.includes('UPLOAD')) {
                    iconEl = <Upload className="h-3.5 w-3.5 text-violet-600" />;
                    badgeBg = 'bg-violet-50 ring-violet-200';
                  }

                  return (
                    <div key={act.id} className="relative flex items-start gap-3">
                      <div
                        className={cn(
                          'relative z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-2',
                          badgeBg
                        )}
                      >
                        {iconEl}
                      </div>
                      <div className="flex-1 min-w-0 rounded-xl border border-tam-sand/70 bg-tam-canvas/40 hover:bg-tam-gold-soft/30 px-3 py-2 transition">
                        <div className="text-xs text-stone-800 leading-snug">
                          <strong className="text-tam-brown-900">{act.userNama}</strong> — {act.description}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-tam-muted">
                          <span>{formatDateTime(act.createdAt)}</span>
                          <span className="rounded-md bg-white border border-tam-sand px-1.5 py-0.5 font-bold uppercase text-tam-bronze-dark">
                            {act.module}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};
