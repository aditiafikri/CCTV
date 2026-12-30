import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Download,
  Printer,
  FileSpreadsheet,
  FileText,
  Share2,
  Copy,
  CheckCircle2,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Sparkles,
  Trash2,
  Power,
  ExternalLink,
  MessageCircle,
  Database,
  Calculator,
  ShieldCheck,
} from 'lucide-react';
import { api, getApiError, downloadBlob } from '@/services/api';
import { Armada, JenisTrayek, KatalogKelas, PaginatedResponse } from '@/types';
import { Button, Card, Modal, Skeleton } from '@/components/ui';
import { SeriBadge } from '@/components/common/Badges';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateTime, formatSigned, NAMA_BULAN } from '@/utils/format';

interface OkupansiPlatRow {
  armadaId: number;
  platNomor: string;
  namaArmada: string;
  rute: string;
  seriKode: string | null;
  kapasitasKursi?: number;
  jumlahTrip: number;
  totalLoket: number;
  totalManifest: number;
  totalCctv: number;
  selisih: number;
  rataRataPnp?: number;
  okupansiPersen?: number;
}

interface OkupansiResponse {
  filter: { jenisTrayek: JenisTrayek; bulan: number; namaBulan: string; tahun: number; onlyFinal: boolean };
  ringkasan: {
    totalTrip: number;
    totalTripTermasukOff: number;
    totalCctv: number;
    totalManifest: number;
    totalLoket: number;
    totalKapasitasKursi?: number;
    rataRataPenumpangPerTrip?: number;
    okupansiPersen?: number;
    tingkatKepatuhanPersen?: number;
    totalSelisihManifestCctv: number;
    totalTripSesuai: number;
    totalTripAnomali: number;
    totalTripBelumDiperiksa: number;
  };
  rekapPerKota: { kota: string; totalLoket: number; totalManifest: number; totalCctv: number; selisih: number }[];
  rekapPerPlat: OkupansiPlatRow[];
  topArmadaSelisih?: OkupansiPlatRow[];
  rekapPerRute: { rute: string; jumlahTrip: number; totalManifest: number; totalCctv: number }[];
  ringkasanAnomali: {
    manifestBelumFix: number;
    tidakAdaSuratJalan: number;
    tidakAdaKeterangan: number;
    perjalananOff: number;
    tidakAdaCctv: number;
    selisihPenumpang: number;
    tripBelumSelesai: number;
  };
  trenBulanan: { periode: string; manifest: number; cctv: number; loket: number; anomali: number }[];
}

interface OkupansiShareRecord {
  token: string;
  judul: string;
  jenisTrayek: JenisTrayek;
  bulan: number;
  tahun: number;
  onlyFinal: boolean;
  catatanPimpinan: string | null;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  accessCount: number;
  lastAccessedAt: string | null;
}

export const OkupansiPage: React.FC = () => {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initTab = (searchParams.get('tab') === 'AKAP' ? 'AKAP' : 'AKDP') as JenisTrayek;

  const [tab, setTab] = useState<JenisTrayek>(initTab);
  const [bulan, setBulan] = useState(0);
  const [tahun, setTahun] = useState(new Date().getFullYear());
  const [armadaId, setArmadaId] = useState('');
  const [katalogKelasId, setKatalogKelasId] = useState('');
  const [onlyFinal, setOnlyFinal] = useState(false);

  const [armadas, setArmadas] = useState<Armada[]>([]);
  const [kelasList, setKelasList] = useState<KatalogKelas[]>([]);
  const [data, setData] = useState<OkupansiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showGuide, setShowGuide] = useState(false);

  // Share to Boss Modal State
  const [shareOpen, setShareOpen] = useState(false);
  const [shares, setShares] = useState<OkupansiShareRecord[]>([]);
  const [sharesLoading, setSharesLoading] = useState(false);
  const [creatingShare, setCreatingShare] = useState(false);
  const [shareForm, setShareForm] = useState({
    judul: '',
    catatanPimpinan: '',
    expiresInDays: 30,
  });

  useEffect(() => {
    Promise.all([
      api.get<PaginatedResponse<Armada>>('/armada', { params: { all: 'true' } }),
      api.get<{ data: KatalogKelas[] }>('/katalog-kelas').catch(() => ({ data: { data: [] as KatalogKelas[] } })),
    ])
      .then(([aRes, kRes]) => {
        setArmadas(aRes.data.data);
        setKelasList(kRes.data.data);
      })
      .catch(() => undefined);
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get<OkupansiResponse>('/okupansi', {
        params: {
          jenisTrayek: tab,
          bulan: bulan || undefined,
          tahun,
          armadaId: armadaId || undefined,
          katalogKelasId: tab === 'AKAP' && katalogKelasId ? katalogKelasId : undefined,
          onlyFinal,
        },
      });
      setData(res.data);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, bulan, tahun, armadaId, katalogKelasId, onlyFinal]);

  const loadShares = async () => {
    setSharesLoading(true);
    try {
      const res = await api.get<{ data: OkupansiShareRecord[] }>('/okupansi/shares');
      setShares(res.data.data || []);
    } catch {
      // ignore
    } finally {
      setSharesLoading(false);
    }
  };

  const openShareModal = () => {
    const namaBulan = NAMA_BULAN.find((b) => b.value === bulan)?.label || 'Semua Bulan';
    setShareForm({
      judul: `Laporan Okupansi ${tab} — ${namaBulan} ${tahun}`,
      catatanPimpinan: '',
      expiresInDays: 30,
    });
    setShareOpen(true);
    loadShares();
  };

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingShare(true);
    try {
      const res = await api.post<{ data: OkupansiShareRecord }>('/okupansi/shares', {
        jenisTrayek: tab,
        bulan,
        tahun,
        onlyFinal,
        judul: shareForm.judul,
        catatanPimpinan: shareForm.catatanPimpinan,
        expiresInDays: Number(shareForm.expiresInDays),
      });
      toast.success('Link laporan eksekutif berhasil dibuat & siap dikirim ke atasan.');
      const url = `${window.location.origin}/laporan/okupansi/${res.data.data.token}`;
      navigator.clipboard?.writeText(url).catch(() => undefined);
      loadShares();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setCreatingShare(false);
    }
  };

  const handleToggleShare = async (s: OkupansiShareRecord) => {
    try {
      await api.patch(`/okupansi/shares/${s.token}`, { isActive: !s.isActive });
      toast.success(s.isActive ? 'Link dicabut (tidak dapat diakses).' : 'Link diaktifkan kembali.');
      loadShares();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleDeleteShare = async (s: OkupansiShareRecord) => {
    try {
      await api.delete(`/okupansi/shares/${s.token}`);
      toast.success('Link laporan dihapus.');
      loadShares();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const copyShareUrl = (token: string) => {
    const url = `${window.location.origin}/laporan/okupansi/${token}`;
    navigator.clipboard?.writeText(url);
    toast.success('Tautan laporan disalin ke clipboard.');
  };

  const copyWhatsAppSummary = (s: OkupansiShareRecord) => {
    const url = `${window.location.origin}/laporan/okupansi/${s.token}`;
    const rk = data?.ringkasan;
    const text = [
      `Yth. Pimpinan PT. Tunas Antarnusa Muda (PO TAM),`,
      ``,
      `Berikut tautan *${s.judul}* (tanpa perlu login):`,
      url,
      ...(rk
        ? [
            ``,
            `Ringkasan singkat:`,
            `• Total Trip Aktif: ${rk.totalTrip} trip`,
            `• Kepatuhan SOP: ${rk.tingkatKepatuhanPersen ?? 0}%`,
            `• Penumpang CCTV: ${rk.totalCctv} pnp (okupansi kursi ${rk.okupansiPersen ?? 0}%)`,
            `• Selisih CCTV vs Manifest: ${formatSigned(rk.totalSelisihManifestCctv)}`,
          ]
        : []),
      ...(s.catatanPimpinan ? [``, `Catatan: ${s.catatanPimpinan}`] : []),
    ].join('\n');
    navigator.clipboard?.writeText(text);
    toast.success('Pesan siap kirim WhatsApp berhasil disalin!');
  };

  const handleExport = (format: 'xlsx' | 'csv' | 'pdf') => {
    downloadBlob(`/okupansi/export`, `laporan-okupansi-${tab.toLowerCase()}-${tahun}.${format}`, {
      format,
      jenisTrayek: tab,
      bulan: bulan || undefined,
      tahun,
      armadaId: armadaId || undefined,
      katalogKelasId: tab === 'AKAP' && katalogKelasId ? katalogKelasId : undefined,
      onlyFinal,
    });
  };

  const rk = data?.ringkasan;
  const topUnit = data?.topArmadaSelisih?.[0];

  return (
    <div className="space-y-5">
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Laporan Okupansi Penumpang {tab}</h2>
          <p className="text-xs text-tam-muted">
            Otomatis dari Report Penumpang harian — siap dibagikan ke atasan tanpa login &amp; cetak PDF siap presentasi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={openShareModal} className="border-tam-gold/60">
            <Share2 className="h-3.5 w-3.5 text-tam-bronze" /> Bagikan ke Atasan
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('pdf')}>
            <FileText className="h-3.5 w-3.5 text-red-600" /> PDF Eksekutif
          </Button>
          <Button variant="gold" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-tam-sand no-print">
        <div className="flex gap-2">
          {(['AKDP', 'AKAP'] as JenisTrayek[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                setArmadaId('');
                setKatalogKelasId('');
                setSearchParams({ tab: t });
              }}
              className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
                tab === t
                  ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg'
                  : 'border-transparent text-tam-muted hover:text-tam-brown-800'
              }`}
            >
              Okupansi {t}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 mb-1 text-xs font-semibold text-tam-bronze hover:bg-tam-gold-soft/60 transition"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Cara Kerja Laporan
          {showGuide ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Collapsible Cara Kerja 3-Step Visual Guide */}
      <div className={`${showGuide ? 'block' : 'hidden'} no-print`}>
        <Card className="p-4 bg-tam-gold-soft/40 border-tam-gold/40">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-tam-brown-900 mb-3">
            <HelpCircle className="h-4 w-4 text-tam-bronze" />
            Bagaimana Laporan Okupansi Ini Bekerja?
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-white border border-tam-sand p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-tam-brown-900">
                <Database className="h-3.5 w-3.5 text-tam-bronze" /> 1. Sumber Data Otomatis
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                Seluruh angka ditarik langsung dari input harian <strong>Report Penumpang {tab}</strong> — tidak ada input ulang sehingga objektif dan bebas manipulasi ganda.
              </p>
            </div>
            <div className="rounded-xl bg-white border border-tam-sand p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-tam-brown-900">
                <Calculator className="h-3.5 w-3.5 text-tam-bronze" /> 2. Rumus &amp; Arti Selisih
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                <strong>Selisih = CCTV − Manifest</strong>. Nilai <span className="text-emerald-700 font-bold">0</span> = sesuai; <span className="text-red-700 font-bold">positif (+)</span> = penumpang CCTV lebih banyak dari manifest (perlu evaluasi); <span className="text-amber-700 font-bold">negatif (−)</span> = cek administrasi.
              </p>
            </div>
            <div className="rounded-xl bg-white border border-tam-sand p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-tam-brown-900">
                <ShieldCheck className="h-3.5 w-3.5 text-tam-bronze" /> 3. Tanpa Hitung Ganda
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                Trip berstatus <strong>Off / Mati</strong> dicatat di anomali namun <em>tidak</em> dimasukkan ke rata-rata okupansi, dan titik transit tidak dihitung ganda.
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 no-print">
        <select value={bulan} onChange={(e) => setBulan(Number(e.target.value))} className="tam-input">
          {NAMA_BULAN.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
        </select>
        <select value={tahun} onChange={(e) => setTahun(Number(e.target.value))} className="tam-input">
          {[2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={armadaId} onChange={(e) => setArmadaId(e.target.value)} className="tam-input">
          <option value="">Semua Plat Nomor</option>
          {armadas.filter((a) => a.jenisTrayek === tab).map((a) => <option key={a.id} value={a.id}>{a.platNomor}</option>)}
        </select>
        {tab === 'AKAP' && (
          <select value={katalogKelasId} onChange={(e) => setKatalogKelasId(e.target.value)} className="tam-input">
            <option value="">Semua Seri Kelas</option>
            {kelasList.map((k) => <option key={k.id} value={k.id}>{k.kodeSeri}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 text-xs font-semibold text-tam-brown-800 px-2">
          <input type="checkbox" checked={onlyFinal} onChange={(e) => setOnlyFinal(e.target.checked)} />
          Hanya Data Final
        </label>
      </Card>

      {loading || !data || !rk ? (
        <div className="space-y-4 no-print">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          <div className="space-y-5 no-print">
          {/* KOTAK KESIMPULAN EKSEKUTIF OTOMATIS */}
          <Card className="p-4 sm:p-5 bg-gradient-to-br from-tam-brown-950 via-tam-brown-900 to-tam-brown-800 border-tam-gold/40 text-white rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-tam-gold/20 border border-tam-gold/40 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-tam-gold-light">
                <Sparkles className="h-3 w-3 text-tam-gold" /> Kesimpulan Eksekutif Otomatis
              </span>
              <span className="text-[11px] font-semibold text-tam-gold-light/85">
                {data.filter.namaBulan} {data.filter.tahun} · {tab}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3 space-y-1">
                <div className="text-[10px] font-bold uppercase text-tam-gold-light/80">Kepatuhan Operasional</div>
                <div className="text-xl font-extrabold text-white tabular-nums">
                  {rk.tingkatKepatuhanPersen ?? 0}%
                </div>
                <p className="text-[11px] text-stone-200/90 leading-snug">
                  <strong>{rk.totalTripSesuai}</strong> dari <strong>{rk.totalTrip}</strong> trip aktif sudah sesuai prosedur monitoring.
                </p>
              </div>

              <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3 space-y-1">
                <div className="text-[10px] font-bold uppercase text-tam-gold-light/80">Keterisian Kursi (Load Factor)</div>
                <div className="text-xl font-extrabold text-tam-gold-light tabular-nums">
                  {rk.okupansiPersen ?? 0}%
                </div>
                <p className="text-[11px] text-stone-200/90 leading-snug">
                  Rata-rata <strong>{rk.rataRataPenumpangPerTrip ?? 0}</strong> pnp/trip (total <strong>{rk.totalCctv}</strong> pnp CCTV).
                </p>
              </div>

              <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3 space-y-1">
                <div className="text-[10px] font-bold uppercase text-tam-gold-light/80">Status Selisih CCTV vs Manifest</div>
                <div
                  className={`text-xl font-extrabold tabular-nums ${
                    rk.totalSelisihManifestCctv > 0 ? 'text-red-300' : 'text-emerald-300'
                  }`}
                >
                  {formatSigned(rk.totalSelisihManifestCctv)} pnp
                </div>
                <p className="text-[11px] text-stone-200/90 leading-snug">
                  {topUnit ? (
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3 text-amber-300 shrink-0" />
                      Prioritas cek: <strong>{topUnit.platNomor}</strong> (+{topUnit.selisih})
                    </span>
                  ) : (
                    'Aman — tidak ada lonjakan penumpang tanpa tercatat.'
                  )}
                </p>
              </div>
            </div>
          </Card>

          {/* Ringkasan Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {[
              { label: 'Total Trip', val: rk.totalTrip, color: 'text-tam-brown-900' },
              { label: 'PNP CCTV', val: rk.totalCctv, color: 'text-tam-bronze-dark' },
              { label: 'PNP Manifest', val: rk.totalManifest, color: 'text-tam-brown-800' },
              { label: 'PNP Loket', val: rk.totalLoket, color: 'text-stone-700' },
              { label: 'Selisih CCTV-Man', val: formatSigned(rk.totalSelisihManifestCctv), color: rk.totalSelisihManifestCctv > 0 ? 'text-red-700' : 'text-emerald-700' },
              { label: 'Trip Sesuai', val: rk.totalTripSesuai, color: 'text-emerald-700' },
              { label: 'Trip Anomali', val: rk.totalTripAnomali, color: 'text-red-700' },
              { label: 'Belum Diperiksa', val: rk.totalTripBelumDiperiksa, color: 'text-amber-700' },
            ].map((c) => (
              <div key={c.label} className="tam-card p-3">
                <div className="text-[10px] font-semibold text-tam-muted">{c.label}</div>
                <div className={`text-xl font-extrabold mt-0.5 tabular-nums ${c.color}`}>{c.val}</div>
              </div>
            ))}
          </div>

          {/* Tables: Rekap Kota & Ringkasan Anomali */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="p-4 lg:col-span-2">
              <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Rekap Jumlah Akhir PNP Berdasarkan CCTV (per Kota/Titik)</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-tam-canvas text-tam-brown-800">
                    <tr>
                      <th className="px-3 py-2 text-left">Kota / Titik</th>
                      <th className="px-3 py-2 text-right">Total Manifest</th>
                      <th className="px-3 py-2 text-right">Total CCTV</th>
                      <th className="px-3 py-2 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-tam-sand/70">
                    {data.rekapPerKota.length === 0 ? (
                      <tr><td colSpan={4} className="py-6 text-center text-tam-muted">Tidak ada data pada periode ini.</td></tr>
                    ) : (
                      data.rekapPerKota.map((k) => (
                        <tr key={k.kota}>
                          <td className="px-3 py-2 font-semibold text-tam-brown-900">{k.kota}</td>
                          <td className="px-3 py-2 text-right font-mono">{k.totalManifest}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-tam-bronze-dark">{k.totalCctv}</td>
                          <td className={`px-3 py-2 text-right font-mono font-bold ${k.selisih > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                            {formatSigned(k.selisih)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="p-4">
              <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Ringkasan Anomali</h3>
              <div className="space-y-2 text-xs">
                {[
                  { label: 'Manifest Belum Fix', val: data.ringkasanAnomali.manifestBelumFix },
                  { label: 'Tidak Ada Surat Jalan', val: data.ringkasanAnomali.tidakAdaSuratJalan },
                  { label: 'Tidak Ada Keterangan', val: data.ringkasanAnomali.tidakAdaKeterangan },
                  { label: 'Perjalanan Off (Mati)', val: data.ringkasanAnomali.perjalananOff },
                  { label: 'Tidak Ada CCTV', val: data.ringkasanAnomali.tidakAdaCctv },
                  { label: 'Selisih Penumpang', val: data.ringkasanAnomali.selisihPenumpang },
                  { label: 'Trip Belum Selesai', val: data.ringkasanAnomali.tripBelumSelesai },
                ].map((a) => (
                  <div key={a.label} className="flex items-center justify-between rounded-lg bg-tam-canvas px-3 py-2 border border-tam-sand/70">
                    <span className="font-medium text-stone-700">{a.label}</span>
                    <span className={`font-mono font-bold ${a.val > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{a.val}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Rekap per Plat Nomor (dengan Rata2/Trip & % Kursi Terisi) */}
          <Card className="p-4">
            <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Rekap Jumlah Trip &amp; Okupansi Kursi per Plat Nomor</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-tam-canvas text-tam-brown-800">
                  <tr>
                    <th className="px-3 py-2 text-left">Plat Nomor</th>
                    <th className="px-3 py-2 text-left">Nama Armada</th>
                    {tab === 'AKAP' && <th className="px-3 py-2 text-left">Seri</th>}
                    <th className="px-3 py-2 text-left">Rute</th>
                    <th className="px-3 py-2 text-right">Trip</th>
                    <th className="px-3 py-2 text-right">Manifest</th>
                    <th className="px-3 py-2 text-right">CCTV</th>
                    <th className="px-3 py-2 text-right">Selisih</th>
                    <th className="px-3 py-2 text-right">Rata2/Trip</th>
                    <th className="px-3 py-2 text-right w-36">% Kursi Terisi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-tam-sand/70">
                  {data.rekapPerPlat.map((p) => {
                    const pctSeat = p.okupansiPersen ?? 0;
                    return (
                      <tr key={p.platNomor}>
                        <td className="px-3 py-2 font-bold text-tam-brown-900">{p.platNomor}</td>
                        <td className="px-3 py-2">{p.namaArmada}</td>
                        {tab === 'AKAP' && <td className="px-3 py-2"><SeriBadge kodeSeri={p.seriKode} /></td>}
                        <td className="px-3 py-2 text-tam-bronze-dark font-semibold">{p.rute}</td>
                        <td className="px-3 py-2 text-right font-mono">{p.jumlahTrip}</td>
                        <td className="px-3 py-2 text-right font-mono">{p.totalManifest}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{p.totalCctv}</td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${p.selisih > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                          {formatSigned(p.selisih)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-stone-700">{p.rataRataPnp ?? 0}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-2">
                            <div className="hidden sm:block h-1.5 w-14 rounded-full bg-tam-sand overflow-hidden">
                              <div
                                className={`h-full rounded-full ${pctSeat >= 70 ? 'bg-emerald-500' : pctSeat >= 40 ? 'bg-tam-gold' : 'bg-amber-400'}`}
                                style={{ width: `${Math.min(100, pctSeat)}%` }}
                              />
                            </div>
                            <span className="font-mono font-bold text-tam-brown-900 w-11 text-right">{pctSeat}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4">
              <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Tren Penumpang CCTV &amp; Manifest per Bulan</h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.trenBulanan}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6DDD2" />
                    <XAxis dataKey="periode" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="cctv" name="CCTV" stroke="#D4A44C" strokeWidth={2.5} />
                    <Line type="monotone" dataKey="manifest" name="Manifest" stroke="#4E3120" strokeWidth={2.5} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Perbandingan CCTV vs Manifest per Kota</h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.rekapPerKota}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6DDD2" />
                    <XAxis dataKey="kota" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="totalManifest" name="Manifest" fill="#4E3120" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="totalCctv" name="CCTV" fill="#D4A44C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Jumlah Trip per Armada</h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.rekapPerPlat}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6DDD2" />
                    <XAxis dataKey="platNomor" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="jumlahTrip" name="Jumlah Trip" fill="#9A6B3F" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Tren Anomali Bulanan</h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.trenBulanan}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6DDD2" />
                    <XAxis dataKey="periode" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="anomali" name="Jumlah Trip Anomali" fill="#B91C1C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          </div>

          {/* Dedicated Formal Executive Print Report */}
          <div className="print-only space-y-3 text-stone-900">
            {/* Letterhead */}
            <div className="overflow-hidden rounded-t-md border-b-[3px] border-[#D4A44C] bg-[#2B1A11] px-4 py-3 text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#E6C174]">
                  PT. Tunas Antarnusa Muda (PO TAM)
                </div>
                <div className="text-base font-extrabold tracking-wide leading-tight mt-0.5">
                  LAPORAN EKSEKUTIF OKUPANSI PENUMPANG ({tab})
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E6C174]">Periode Laporan</div>
                <div className="text-xs font-extrabold">
                  {data.filter.namaBulan.toUpperCase()} {tahun}
                </div>
                {onlyFinal && (
                  <div className="text-[9px] font-semibold text-stone-200">Hanya Data Final</div>
                )}
              </div>
            </div>

            {/* 3-Column Executive Summary */}
            <div className="grid grid-cols-3 gap-2.5 rounded-md border border-[#D4A44C] bg-[#FAF2E0] p-2.5 print-avoid-break">
              <div className="rounded bg-white border border-stone-200 p-2">
                <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#9A6B3F]">
                  Kepatuhan Operasional
                </div>
                <div className="text-lg font-extrabold text-[#2B1A11] tabular-nums leading-tight mt-0.5">
                  {rk.tingkatKepatuhanPersen ?? 0}%
                </div>
                <div className="text-[8.5px] text-stone-600 mt-0.5">
                  {rk.totalTripSesuai} dari {rk.totalTrip} trip aktif sesuai prosedur.
                </div>
              </div>
              <div className="rounded bg-white border border-stone-200 p-2">
                <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#9A6B3F]">
                  Keterisian Kursi (Load Factor)
                </div>
                <div className="text-lg font-extrabold text-[#2B1A11] tabular-nums leading-tight mt-0.5">
                  {rk.okupansiPersen ?? 0}%
                </div>
                <div className="text-[8.5px] text-stone-600 mt-0.5">
                  Rata-rata {rk.rataRataPenumpangPerTrip ?? 0} pnp/trip (total {rk.totalCctv} pnp CCTV).
                </div>
              </div>
              <div className="rounded bg-white border border-stone-200 p-2">
                <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#9A6B3F]">
                  Selisih CCTV vs Manifest
                </div>
                <div
                  className={`text-lg font-extrabold tabular-nums leading-tight mt-0.5 ${
                    rk.totalSelisihManifestCctv > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {formatSigned(rk.totalSelisihManifestCctv)} pnp
                </div>
                <div className="text-[8.5px] text-stone-600 mt-0.5">
                  {topUnit
                    ? `Prioritas cek: ${topUnit.platNomor} (${formatSigned(topUnit.selisih)})`
                    : 'Aman — tidak ada lonjakan penumpang.'}
                </div>
              </div>
            </div>

            {/* 4 KPI Strip */}
            <div className="grid grid-cols-4 gap-2 print-avoid-break">
              {[
                { label: 'Total Trip Aktif', val: `${rk.totalTrip} trip`, border: 'border-t-[#2B1A11]' },
                { label: 'Penumpang CCTV', val: `${rk.totalCctv} pnp`, border: 'border-t-[#D4A44C]' },
                { label: 'Penumpang Manifest', val: `${rk.totalManifest} pnp`, border: 'border-t-[#9A6B3F]' },
                { label: 'Trip Anomali', val: `${rk.totalTripAnomali} trip`, border: 'border-t-red-600' },
              ].map((k) => (
                <div
                  key={k.label}
                  className={`rounded border border-stone-300 border-t-[3px] ${k.border} bg-white px-3 py-1.5`}
                >
                  <div className="text-[8px] font-bold uppercase tracking-wide text-stone-500">{k.label}</div>
                  <div className="text-sm font-extrabold text-[#2B1A11] tabular-nums mt-0.5">{k.val}</div>
                </div>
              ))}
            </div>

            {/* Side-by-side: Rekap per Kota & Ringkasan Anomali */}
            <div className="grid grid-cols-12 gap-3 print-avoid-break">
              <div className="col-span-7">
                <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#2B1A11] border-l-[3px] border-[#D4A44C] pl-2 mb-1">
                  Rekap Penumpang per Kota / Titik
                </div>
                <table className="w-full border-collapse border border-stone-300">
                  <thead>
                    <tr className="bg-[#2B1A11] text-white">
                      <th className="border border-[#4E3120] text-left">Kota / Titik</th>
                      <th className="border border-[#4E3120] text-right">Loket</th>
                      <th className="border border-[#4E3120] text-right">Manifest</th>
                      <th className="border border-[#4E3120] text-right">CCTV</th>
                      <th className="border border-[#4E3120] text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rekapPerKota.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="border border-stone-300 text-center text-stone-500 py-2">
                          Tidak ada data pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      data.rekapPerKota.map((k, i) => (
                        <tr key={k.kota} className={i % 2 === 1 ? 'bg-stone-50' : 'bg-white'}>
                          <td className="border border-stone-300 font-semibold text-stone-900">{k.kota}</td>
                          <td className="border border-stone-300 text-right font-mono">{k.totalLoket}</td>
                          <td className="border border-stone-300 text-right font-mono">{k.totalManifest}</td>
                          <td className="border border-stone-300 text-right font-mono font-bold">{k.totalCctv}</td>
                          <td
                            className={`border border-stone-300 text-right font-mono font-bold ${
                              k.selisih > 0 ? 'bg-red-50 text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatSigned(k.selisih)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="col-span-5">
                <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#2B1A11] border-l-[3px] border-[#D4A44C] pl-2 mb-1">
                  Ringkasan Anomali Operasional
                </div>
                <table className="w-full border-collapse border border-stone-300">
                  <thead>
                    <tr className="bg-[#2B1A11] text-white">
                      <th className="border border-[#4E3120] text-left">Kategori Anomali</th>
                      <th className="border border-[#4E3120] text-right w-16">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { label: 'Manifest Belum Fix', val: data.ringkasanAnomali.manifestBelumFix },
                      { label: 'Tidak Ada Surat Jalan', val: data.ringkasanAnomali.tidakAdaSuratJalan },
                      { label: 'Tidak Ada Keterangan', val: data.ringkasanAnomali.tidakAdaKeterangan },
                      { label: 'Perjalanan Off (Mati)', val: data.ringkasanAnomali.perjalananOff },
                      { label: 'Tidak Ada CCTV', val: data.ringkasanAnomali.tidakAdaCctv },
                      { label: 'Selisih Penumpang', val: data.ringkasanAnomali.selisihPenumpang },
                      { label: 'Trip Belum Selesai', val: data.ringkasanAnomali.tripBelumSelesai },
                    ].map((a, i) => (
                      <tr key={a.label} className={i % 2 === 1 ? 'bg-stone-50' : 'bg-white'}>
                        <td className="border border-stone-300 font-medium text-stone-800">{a.label}</td>
                        <td
                          className={`border border-stone-300 text-right font-mono font-bold ${
                            a.val > 0 ? 'bg-red-50 text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {a.val}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Full Armada Table with Total Row */}
            <div>
              <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#2B1A11] border-l-[3px] border-[#D4A44C] pl-2 mb-1">
                Rekap Performa &amp; Okupansi per Armada ({data.rekapPerPlat.length} Unit)
              </div>
              <table className="w-full border-collapse border border-stone-300">
                <thead>
                  <tr className="bg-[#2B1A11] text-white">
                    <th className="border border-[#4E3120] text-center w-7">No</th>
                    <th className="border border-[#4E3120] text-left">Plat Nomor</th>
                    <th className="border border-[#4E3120] text-left">Nama Armada</th>
                    {tab === 'AKAP' && <th className="border border-[#4E3120] text-center">Seri</th>}
                    <th className="border border-[#4E3120] text-left">Rute</th>
                    <th className="border border-[#4E3120] text-right">Trip</th>
                    <th className="border border-[#4E3120] text-right">Manifest</th>
                    <th className="border border-[#4E3120] text-right">CCTV</th>
                    <th className="border border-[#4E3120] text-right">Selisih</th>
                    <th className="border border-[#4E3120] text-right">Rata2/Trip</th>
                    <th className="border border-[#4E3120] text-right">% Kursi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rekapPerPlat.length === 0 ? (
                    <tr>
                      <td
                        colSpan={tab === 'AKAP' ? 11 : 10}
                        className="border border-stone-300 text-center text-stone-500 py-3"
                      >
                        Tidak ada data armada pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    data.rekapPerPlat.map((p, idx) => (
                      <tr key={p.platNomor} className={idx % 2 === 1 ? 'bg-stone-50' : 'bg-white'}>
                        <td className="border border-stone-300 text-center text-stone-500">{idx + 1}</td>
                        <td className="border border-stone-300 font-bold text-[#2B1A11] whitespace-nowrap">{p.platNomor}</td>
                        <td className="border border-stone-300">{p.namaArmada}</td>
                        {tab === 'AKAP' && (
                          <td className="border border-stone-300 text-center font-bold">{p.seriKode || '-'}</td>
                        )}
                        <td className="border border-stone-300 font-medium text-[#9A6B3F]">{p.rute}</td>
                        <td className="border border-stone-300 text-right font-mono">{p.jumlahTrip}</td>
                        <td className="border border-stone-300 text-right font-mono">{p.totalManifest}</td>
                        <td className="border border-stone-300 text-right font-mono font-bold">{p.totalCctv}</td>
                        <td
                          className={`border border-stone-300 text-right font-mono font-bold ${
                            p.selisih > 0
                              ? 'bg-red-50 text-red-700'
                              : p.selisih < 0
                              ? 'bg-amber-50 text-amber-800'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatSigned(p.selisih)}
                        </td>
                        <td className="border border-stone-300 text-right font-mono">{p.rataRataPnp ?? 0}</td>
                        <td className="border border-stone-300 text-right font-mono font-bold text-[#2B1A11]">
                          {p.okupansiPersen ?? 0}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {data.rekapPerPlat.length > 0 && (
                  <tfoot>
                    <tr className="bg-[#2B1A11] text-[#E6C174] font-extrabold">
                      <td
                        colSpan={tab === 'AKAP' ? 5 : 4}
                        className="border border-[#4E3120] text-right uppercase"
                      >
                        TOTAL KESELURUHAN
                      </td>
                      <td className="border border-[#4E3120] text-right font-mono">{rk.totalTrip}</td>
                      <td className="border border-[#4E3120] text-right font-mono">{rk.totalManifest}</td>
                      <td className="border border-[#4E3120] text-right font-mono">{rk.totalCctv}</td>
                      <td className="border border-[#4E3120] text-right font-mono">
                        {formatSigned(rk.totalSelisihManifestCctv)}
                      </td>
                      <td className="border border-[#4E3120] text-right font-mono">
                        {rk.rataRataPenumpangPerTrip ?? 0}
                      </td>
                      <td className="border border-[#4E3120] text-right font-mono">
                        {rk.okupansiPersen ?? 0}%
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Compact 3-Bullet Cara Kerja */}
            <div className="rounded border border-stone-300 bg-[#F7F5F0] px-3 py-2 text-[8.5px] text-stone-700 print-avoid-break">
              <strong className="uppercase text-[#2B1A11] mr-2">Cara Kerja Laporan:</strong>
              <span>
                (1) Data ditarik otomatis dari Report Penumpang {tab} harian tanpa input ulang.{' '}
                (2) Selisih = CCTV − Manifest (0 = sesuai; + = indikasi penumpang di luar loket; − = cek administrasi).{' '}
                (3) Perjalanan Off dipisahkan ke anomali &amp; titik transit tidak dihitung ganda.
              </span>
            </div>

            <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-[8px] text-stone-500 print-avoid-break">
              <span>PT. Tunas Antarnusa Muda (PO TAM) · Sistem Monitoring CCTV Armada</span>
              <span>Dicetak: {formatDateTime(new Date().toISOString())}</span>
            </div>
          </div>
        </>
      )}

      {/* Modal Bagikan Laporan ke Atasan (Tanpa Login) */}
      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Bagikan Laporan Okupansi ke Atasan"
        subtitle="Buat tautan publik aman yang bisa langsung dibuka pimpinan di HP / laptop tanpa login."
        size="xl"
      >
        <div className="space-y-5 text-xs">
          <form onSubmit={handleCreateShare} className="rounded-xl bg-tam-canvas border border-tam-sand p-4 space-y-3">
            <div className="font-bold text-tam-brown-900">
              Buat Link Baru untuk Filter Saat Ini ({tab} · {NAMA_BULAN.find((b) => b.value === bulan)?.label} {tahun})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="tam-label">Judul Laporan *</label>
                <input
                  required
                  value={shareForm.judul}
                  onChange={(e) => setShareForm({ ...shareForm, judul: e.target.value })}
                  className="tam-input"
                />
              </div>
              <div>
                <label className="tam-label">Masa Berlaku</label>
                <select
                  value={shareForm.expiresInDays}
                  onChange={(e) => setShareForm({ ...shareForm, expiresInDays: Number(e.target.value) })}
                  className="tam-input"
                >
                  <option value={7}>7 Hari</option>
                  <option value={14}>14 Hari</option>
                  <option value={30}>30 Hari</option>
                  <option value={90}>90 Hari</option>
                  <option value={0}>Tanpa Batas Waktu</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="tam-label">Catatan untuk Pimpinan (Opsional)</label>
                <textarea
                  rows={2}
                  placeholder="Contoh: Mohon arahan terkait unit yang mengalami selisih pada minggu ke-2."
                  value={shareForm.catatanPimpinan}
                  onChange={(e) => setShareForm({ ...shareForm, catatanPimpinan: e.target.value })}
                  className="tam-input"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button variant="gold" size="sm" type="submit" loading={creatingShare}>
                <Share2 className="h-3.5 w-3.5" /> Buat &amp; Salin Link Laporan
              </Button>
            </div>
          </form>

          <div className="space-y-2">
            <div className="font-bold text-tam-brown-900">Daftar Link Aktif / Riwayat ({shares.length})</div>
            {sharesLoading ? (
              <Skeleton className="h-20 w-full" />
            ) : shares.length === 0 ? (
              <p className="text-center text-tam-muted py-6 border border-dashed border-tam-sand rounded-xl">
                Belum ada tautan laporan yang dibuat.
              </p>
            ) : (
              <div className="divide-y divide-tam-sand border border-tam-sand rounded-xl overflow-hidden">
                {shares.map((s) => (
                  <div key={s.token} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white hover:bg-tam-canvas/40">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-tam-brown-900 truncate">{s.judul}</strong>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            s.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                          }`}
                        >
                          {s.isActive ? 'Aktif' : 'Dicabut'}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-tam-muted flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>Dilihat: <strong>{s.accessCount}x</strong></span>
                        <span>Dibuat: {formatDateTime(s.createdAt)}</span>
                        <span>
                          Berlaku: {s.expiresAt ? formatDateTime(s.expiresAt) : 'Tanpa batas'}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <Button variant="outline" size="sm" onClick={() => copyShareUrl(s.token)} title="Salin Link">
                        <Copy className="h-3 w-3" /> Link
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => copyWhatsAppSummary(s)} title="Salin pesan siap kirim WhatsApp">
                        <MessageCircle className="h-3 w-3 text-emerald-600" /> WA
                      </Button>
                      <a
                        href={`/laporan/okupansi/${s.token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center rounded-md border border-tam-sand bg-white p-1.5 text-tam-brown-800 hover:bg-tam-canvas"
                        title="Buka pratinjau halaman atasan"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleToggleShare(s)}
                        title={s.isActive ? 'Cabut akses link' : 'Aktifkan kembali'}
                      >
                        <Power className={`h-3.5 w-3.5 ${s.isActive ? 'text-amber-600' : 'text-emerald-600'}`} />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => handleDeleteShare(s)} title="Hapus link">
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>Halaman publik hanya menampilkan periode laporan yang dibagikan — data internal &amp; modul lain tidak dapat diakses.</span>
          </div>
        </div>
      </Modal>
    </div>
  );
};
