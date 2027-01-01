import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  FileText,
  Printer,
  AlertTriangle,
  Sparkles,
  Database,
  Calculator,
  ShieldCheck,
  Lock,
  CheckCircle2,
} from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { TamLogo, SeriBadge } from '@/components/common/Badges';
import { Button, Card, Skeleton } from '@/components/ui';
import { formatDateTime, formatSigned } from '@/utils/format';

interface PublicOkupansiPayload {
  share: {
    judul: string;
    catatanPimpinan: string | null;
    createdBy: string;
    createdAt: string;
    expiresAt: string | null;
    accessCount: number;
  };
  data: {
    filter: { jenisTrayek: 'AKDP' | 'AKAP'; bulan: number; namaBulan: string; tahun: number; onlyFinal: boolean };
    ringkasan: {
      totalTrip: number;
      totalCctv: number;
      totalManifest: number;
      totalLoket: number;
      rataRataPenumpangPerTrip: number;
      okupansiPersen: number;
      tingkatKepatuhanPersen: number;
      totalSelisihManifestCctv: number;
      totalTripSesuai: number;
      totalTripAnomali: number;
      totalTripBelumDiperiksa: number;
    };
    rekapPerKota: { kota: string; totalManifest: number; totalCctv: number; selisih: number }[];
    rekapPerPlat: {
      platNomor: string;
      namaArmada: string;
      seriKode: string | null;
      rute: string;
      jumlahTrip: number;
      totalManifest: number;
      totalCctv: number;
      selisih: number;
      rataRataPnp: number;
      okupansiPersen: number;
    }[];
    topArmadaSelisih: { platNomor: string; selisih: number }[];
    ringkasanAnomali: {
      manifestBelumFix: number;
      tidakAdaSuratJalan: number;
      tidakAdaKeterangan: number;
      perjalananOff: number;
      tidakAdaCctv: number;
      selisihPenumpang: number;
      tripBelumSelesai: number;
    };
  };
}

export const PublicOkupansiPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [payload, setPayload] = useState<PublicOkupansiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api
      .get<PublicOkupansiPayload>(`/public/okupansi/${token}`)
      .then((res) => setPayload(res.data))
      .catch((err) => setErrorMsg(getApiError(err, 'Tautan laporan tidak tersedia atau sudah berakhir.')))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-tam-canvas p-6 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (errorMsg || !payload) {
    return (
      <div className="min-h-screen bg-tam-canvas flex items-center justify-center p-4">
        <Card className="max-w-md w-full p-6 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-base font-extrabold text-tam-brown-900">Tautan Tidak Dapat Diakses</h2>
          <p className="text-xs text-stone-600 leading-relaxed">{errorMsg}</p>
          <p className="text-[11px] text-tam-muted">Silakan hubungi tim Monitoring CCTV PO TAM untuk tautan terbaru.</p>
        </Card>
      </div>
    );
  }

  const { share, data } = payload;
  const rk = data.ringkasan;
  const topUnit = data.topArmadaSelisih?.[0];

  return (
    <div className="min-h-screen bg-tam-canvas">
      {/* Standalone Branded Executive Header */}
      <header className="no-print bg-gradient-to-r from-tam-brown-950 via-tam-brown-900 to-tam-brown-800 border-b border-tam-gold/40 text-white shadow-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <TamLogo light />
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/public/okupansi/${token}/pdf`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 text-white hover:from-sky-400 hover:to-blue-500 px-3.5 py-2 text-xs font-bold shadow-sm transition"
            >
              <FileText className="h-3.5 w-3.5" /> Download PDF Eksekutif
            </a>
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              <Printer className="h-3.5 w-3.5" /> Cetak
            </Button>
          </div>
        </div>
      </header>

      <main className="no-print max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Title & Period */}
        <div className="text-center sm:text-left">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-tam-gold-soft border border-tam-gold/50 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-tam-bronze-dark mb-1.5">
            Laporan Eksekutif · {data.filter.jenisTrayek} · {data.filter.namaBulan} {data.filter.tahun}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-tam-brown-900">{share.judul}</h1>
          <p className="text-xs text-tam-muted mt-0.5">
            Disiapkan oleh {share.createdBy} pada {formatDateTime(share.createdAt)} · Data resmi Monitoring CCTV PO TAM
          </p>
        </div>

        {/* Catatan Pimpinan (bila ada) */}
        {share.catatanPimpinan && (
          <div className="rounded-xl border border-tam-gold/50 bg-tam-gold-soft/70 px-4 py-3 text-xs text-tam-brown-900">
            <strong className="uppercase text-[10px] tracking-wider text-tam-bronze-dark block mb-0.5">
              Catatan Tim Monitoring
            </strong>
            <p className="leading-relaxed">{share.catatanPimpinan}</p>
          </div>
        )}

        {/* Executive Summary Hero */}
        <Card className="p-4 sm:p-5 bg-gradient-to-br from-tam-brown-950 via-tam-brown-900 to-tam-brown-800 border-tam-gold/40 text-white rounded-2xl">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-tam-gold-light mb-3">
            <Sparkles className="h-3.5 w-3.5 text-tam-gold" /> Ringkasan Eksekutif untuk Pimpinan
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3">
              <div className="text-[10px] font-bold uppercase text-tam-gold-light/80">Kepatuhan Operasional</div>
              <div className="text-2xl font-extrabold text-white tabular-nums mt-0.5">{rk.tingkatKepatuhanPersen}%</div>
              <p className="text-[11px] text-stone-200 mt-1">{rk.totalTripSesuai} dari {rk.totalTrip} trip aktif sesuai prosedur.</p>
            </div>
            <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3">
              <div className="text-[10px] font-bold uppercase text-tam-gold-light/80">Keterisian Kursi</div>
              <div className="text-2xl font-extrabold text-tam-gold-light tabular-nums mt-0.5">{rk.okupansiPersen}%</div>
              <p className="text-[11px] text-stone-200 mt-1">Rata-rata {rk.rataRataPenumpangPerTrip} pnp/trip (total {rk.totalCctv} pnp CCTV).</p>
            </div>
            <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3">
              <div className="text-[10px] font-bold uppercase text-tam-gold-light/80">Selisih CCTV vs Manifest</div>
              <div className={`text-2xl font-extrabold tabular-nums mt-0.5 ${rk.totalSelisihManifestCctv > 0 ? 'text-red-300' : 'text-emerald-300'}`}>
                {formatSigned(rk.totalSelisihManifestCctv)} pnp
              </div>
              <p className="text-[11px] text-stone-200 mt-1">
                {topUnit ? (
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3 text-amber-300 shrink-0" />
                    Prioritas cek: {topUnit.platNomor} (+{topUnit.selisih})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-emerald-300 shrink-0" />
                    Aman, tidak ada lonjakan.
                  </span>
                )}
              </p>
            </div>
          </div>
        </Card>

        {/* Cara Kerja 3 Langkah */}
        <Card className="p-4 bg-white border-tam-sand">
          <div className="text-xs font-extrabold uppercase tracking-wide text-tam-brown-900 mb-3">
            Cara Kerja &amp; Panduan Membaca Laporan Ini
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-tam-canvas/80 border border-tam-sand/80 p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-tam-brown-900">
                <Database className="h-3.5 w-3.5 text-tam-bronze" /> 1. Otomatis Tanpa Input Ulang
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                Seluruh angka ditarik langsung dari pencatatan harian <strong>Report Penumpang {data.filter.jenisTrayek}</strong>.
              </p>
            </div>
            <div className="rounded-xl bg-tam-canvas/80 border border-tam-sand/80 p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-tam-brown-900">
                <Calculator className="h-3.5 w-3.5 text-tam-bronze" /> 2. Arti Angka Selisih
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                <strong>CCTV − Manifest</strong>. Nilai <strong className="text-emerald-700">0</strong> = sesuai; <strong className="text-red-700">+</strong> = indikasi penumpang di luar loket.
              </p>
            </div>
            <div className="rounded-xl bg-tam-canvas/80 border border-tam-sand/80 p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-tam-brown-900">
                <ShieldCheck className="h-3.5 w-3.5 text-tam-bronze" /> 3. Trip Off &amp; Transit Dipisahkan
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                Perjalanan Off tidak dihitung ke rata-rata okupansi, dan penumpang transit tidak dihitung ganda.
              </p>
            </div>
          </div>
        </Card>

        {/* Chart + Anomali */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="p-4 lg:col-span-2">
            <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Perbandingan Manifest vs CCTV per Kota / Titik</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.rekapPerKota}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE5F0" />
                  <XAxis dataKey="kota" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="totalManifest" name="Manifest" fill="#1E3A5F" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="totalCctv" name="CCTV" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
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

        {/* Rekap per Plat Nomor */}
        <Card className="p-4">
          <h3 className="text-sm font-bold text-tam-brown-900 mb-3">Rekap Performa &amp; Okupansi per Armada</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-tam-canvas text-tam-brown-800">
                <tr>
                  <th className="px-3 py-2 text-left">Plat Nomor</th>
                  <th className="px-3 py-2 text-left">Nama Armada</th>
                  {data.filter.jenisTrayek === 'AKAP' && <th className="px-3 py-2 text-left">Seri</th>}
                  <th className="px-3 py-2 text-right">Trip</th>
                  <th className="px-3 py-2 text-right">Manifest</th>
                  <th className="px-3 py-2 text-right">CCTV</th>
                  <th className="px-3 py-2 text-right">Selisih</th>
                  <th className="px-3 py-2 text-right">Rata2/Trip</th>
                  <th className="px-3 py-2 text-right">% Kursi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tam-sand/70">
                {data.rekapPerPlat.map((p) => (
                  <tr key={p.platNomor}>
                    <td className="px-3 py-2 font-bold text-tam-brown-900 whitespace-nowrap">{p.platNomor}</td>
                    <td className="px-3 py-2">{p.namaArmada}</td>
                    {data.filter.jenisTrayek === 'AKAP' && (
                      <td className="px-3 py-2"><SeriBadge kodeSeri={p.seriKode} /></td>
                    )}
                    <td className="px-3 py-2 text-right font-mono">{p.jumlahTrip}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.totalManifest}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{p.totalCctv}</td>
                    <td className={`px-3 py-2 text-right font-mono font-bold ${p.selisih > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                      {formatSigned(p.selisih)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{p.rataRataPnp}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-tam-brown-900">{p.okupansiPersen}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <footer className="text-center text-[11px] text-tam-muted pt-2 pb-6 space-y-1">
          <div>PT. Tunas Antarnusa Muda (PO TAM) · Sistem Monitoring CCTV Armada</div>
          {share.expiresAt && <div>Tautan laporan ini berlaku sampai {formatDateTime(share.expiresAt)}.</div>}
        </footer>
      </main>

      {/* Dedicated Formal Executive Print Report */}
      <div className="print-only space-y-3 text-stone-900">
        <div className="overflow-hidden rounded-t-md border-b-[3px] border-[#0EA5E9] bg-[#0D1E36] px-4 py-3 text-white flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#7DD3FC]">
              PT. Tunas Antarnusa Muda (PO TAM)
            </div>
            <div className="text-base font-extrabold tracking-wide leading-tight mt-0.5">
              {share.judul}
            </div>
            <div className="text-[8.5px] text-stone-200 mt-0.5">
              Disiapkan oleh {share.createdBy} · {formatDateTime(share.createdAt)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#7DD3FC]">
              {data.filter.jenisTrayek}
            </div>
            <div className="text-xs font-extrabold">
              {data.filter.namaBulan.toUpperCase()} {data.filter.tahun}
            </div>
            {data.filter.onlyFinal && (
              <div className="text-[9px] font-semibold text-stone-200">Hanya Data Final</div>
            )}
          </div>
        </div>

        {share.catatanPimpinan && (
          <div className="rounded border border-[#0EA5E9] bg-[#EFF6FF] px-3 py-2 text-[9px] text-[#0D1E36] print-avoid-break">
            <strong className="uppercase tracking-wider text-[#2563EB] mr-1.5">Catatan Tim Monitoring:</strong>
            {share.catatanPimpinan}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2.5 rounded-md border border-[#0EA5E9] bg-[#EFF6FF] p-2.5 print-avoid-break">
          <div className="rounded bg-white border border-stone-200 p-2">
            <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#2563EB]">
              Kepatuhan Operasional
            </div>
            <div className="text-lg font-extrabold text-[#0D1E36] tabular-nums leading-tight mt-0.5">
              {rk.tingkatKepatuhanPersen}%
            </div>
            <div className="text-[8.5px] text-stone-600 mt-0.5">
              {rk.totalTripSesuai} dari {rk.totalTrip} trip aktif sesuai prosedur.
            </div>
          </div>
          <div className="rounded bg-white border border-stone-200 p-2">
            <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#2563EB]">
              Keterisian Kursi (Load Factor)
            </div>
            <div className="text-lg font-extrabold text-[#0D1E36] tabular-nums leading-tight mt-0.5">
              {rk.okupansiPersen}%
            </div>
            <div className="text-[8.5px] text-stone-600 mt-0.5">
              Rata-rata {rk.rataRataPenumpangPerTrip} pnp/trip (total {rk.totalCctv} pnp CCTV).
            </div>
          </div>
          <div className="rounded bg-white border border-stone-200 p-2">
            <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#2563EB]">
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

        <div className="grid grid-cols-4 gap-2 print-avoid-break">
          {[
            { label: 'Total Trip Aktif', val: `${rk.totalTrip} trip`, border: 'border-t-[#0D1E36]' },
            { label: 'Penumpang CCTV', val: `${rk.totalCctv} pnp`, border: 'border-t-[#0EA5E9]' },
            { label: 'Penumpang Manifest', val: `${rk.totalManifest} pnp`, border: 'border-t-[#2563EB]' },
            { label: 'Trip Anomali', val: `${rk.totalTripAnomali} trip`, border: 'border-t-red-600' },
          ].map((k) => (
            <div
              key={k.label}
              className={`rounded border border-stone-300 border-t-[3px] ${k.border} bg-white px-3 py-1.5`}
            >
              <div className="text-[8px] font-bold uppercase tracking-wide text-stone-500">{k.label}</div>
              <div className="text-sm font-extrabold text-[#0D1E36] tabular-nums mt-0.5">{k.val}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-12 gap-3 print-avoid-break">
          <div className="col-span-7">
            <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#0D1E36] border-l-[3px] border-[#0EA5E9] pl-2 mb-1">
              Rekap Penumpang per Kota / Titik
            </div>
            <table className="w-full border-collapse border border-stone-300">
              <thead>
                <tr className="bg-[#0D1E36] text-white">
                  <th className="border border-[#1E3A5F] text-left">Kota / Titik</th>
                  <th className="border border-[#1E3A5F] text-right">Manifest</th>
                  <th className="border border-[#1E3A5F] text-right">CCTV</th>
                  <th className="border border-[#1E3A5F] text-right">Selisih</th>
                </tr>
              </thead>
              <tbody>
                {data.rekapPerKota.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="border border-stone-300 text-center text-stone-500 py-2">
                      Tidak ada data pada periode ini.
                    </td>
                  </tr>
                ) : (
                  data.rekapPerKota.map((k, i) => (
                    <tr key={k.kota} className={i % 2 === 1 ? 'bg-stone-50' : 'bg-white'}>
                      <td className="border border-stone-300 font-semibold text-stone-900">{k.kota}</td>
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
            <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#0D1E36] border-l-[3px] border-[#0EA5E9] pl-2 mb-1">
              Ringkasan Anomali Operasional
            </div>
            <table className="w-full border-collapse border border-stone-300">
              <thead>
                <tr className="bg-[#0D1E36] text-white">
                  <th className="border border-[#1E3A5F] text-left">Kategori Anomali</th>
                  <th className="border border-[#1E3A5F] text-right w-16">Jumlah</th>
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

        <div>
          <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#0D1E36] border-l-[3px] border-[#0EA5E9] pl-2 mb-1">
            Rekap Performa &amp; Okupansi per Armada ({data.rekapPerPlat.length} Unit)
          </div>
          <table className="w-full border-collapse border border-stone-300">
            <thead>
              <tr className="bg-[#0D1E36] text-white">
                <th className="border border-[#1E3A5F] text-center w-7">No</th>
                <th className="border border-[#1E3A5F] text-left">Plat Nomor</th>
                <th className="border border-[#1E3A5F] text-left">Nama Armada</th>
                {data.filter.jenisTrayek === 'AKAP' && (
                  <th className="border border-[#1E3A5F] text-center">Seri</th>
                )}
                <th className="border border-[#1E3A5F] text-left">Rute</th>
                <th className="border border-[#1E3A5F] text-right">Trip</th>
                <th className="border border-[#1E3A5F] text-right">Manifest</th>
                <th className="border border-[#1E3A5F] text-right">CCTV</th>
                <th className="border border-[#1E3A5F] text-right">Selisih</th>
                <th className="border border-[#1E3A5F] text-right">Rata2/Trip</th>
                <th className="border border-[#1E3A5F] text-right">% Kursi</th>
              </tr>
            </thead>
            <tbody>
              {data.rekapPerPlat.map((p, idx) => (
                <tr key={p.platNomor} className={idx % 2 === 1 ? 'bg-stone-50' : 'bg-white'}>
                  <td className="border border-stone-300 text-center text-stone-500">{idx + 1}</td>
                  <td className="border border-stone-300 font-bold text-[#0D1E36] whitespace-nowrap">{p.platNomor}</td>
                  <td className="border border-stone-300">{p.namaArmada}</td>
                  {data.filter.jenisTrayek === 'AKAP' && (
                    <td className="border border-stone-300 text-center font-bold">{p.seriKode || '-'}</td>
                  )}
                  <td className="border border-stone-300 font-medium text-[#2563EB]">{p.rute}</td>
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
                  <td className="border border-stone-300 text-right font-mono">{p.rataRataPnp}</td>
                  <td className="border border-stone-300 text-right font-mono font-bold text-[#0D1E36]">
                    {p.okupansiPersen}%
                  </td>
                </tr>
              ))}
            </tbody>
            {data.rekapPerPlat.length > 0 && (
              <tfoot>
                <tr className="bg-[#0D1E36] text-[#7DD3FC] font-extrabold">
                  <td
                    colSpan={data.filter.jenisTrayek === 'AKAP' ? 5 : 4}
                    className="border border-[#1E3A5F] text-right uppercase"
                  >
                    TOTAL KESELURUHAN
                  </td>
                  <td className="border border-[#1E3A5F] text-right font-mono">{rk.totalTrip}</td>
                  <td className="border border-[#1E3A5F] text-right font-mono">{rk.totalManifest}</td>
                  <td className="border border-[#1E3A5F] text-right font-mono">{rk.totalCctv}</td>
                  <td className="border border-[#1E3A5F] text-right font-mono">
                    {formatSigned(rk.totalSelisihManifestCctv)}
                  </td>
                  <td className="border border-[#1E3A5F] text-right font-mono">{rk.rataRataPenumpangPerTrip}</td>
                  <td className="border border-[#1E3A5F] text-right font-mono">{rk.okupansiPersen}%</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="rounded border border-stone-300 bg-[#F7F5F0] px-3 py-2 text-[8.5px] text-stone-700 print-avoid-break">
          <strong className="uppercase text-[#0D1E36] mr-2">Cara Kerja Laporan:</strong>
          <span>
            (1) Data ditarik otomatis dari Report Penumpang {data.filter.jenisTrayek} harian tanpa input ulang.{' '}
            (2) Selisih = CCTV − Manifest (0 = sesuai; + = indikasi penumpang di luar loket; − = cek administrasi).{' '}
            (3) Perjalanan Off dipisahkan ke anomali &amp; titik transit tidak dihitung ganda.
          </span>
        </div>

        <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-[8px] text-stone-500 print-avoid-break">
          <span>PT. Tunas Antarnusa Muda (PO TAM) · Sistem Monitoring CCTV Armada</span>
          <span>Dicetak: {formatDateTime(new Date().toISOString())}</span>
        </div>
      </div>
    </div>
  );
};
