import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ColumnDef } from '@tanstack/react-table';
import {
  ClipboardCheck,
  Plus,
  Search,
  Eye,
  Trash2,
  ShieldAlert,
  Download,
  Printer,
  Paperclip,
  CheckCircle2,
  Table2,
  List,
} from 'lucide-react';
import { ReportPenumpangDailyGrid } from './ReportPenumpangDailyGrid';
import { ReportPenumpangAkapGrid } from './ReportPenumpangAkapGrid';
import { ReportGridHandle } from './autoSaveUtils';
import { api, getApiError, downloadBlob } from '@/services/api';
import {
  Armada,
  JenisTrayek,
  KatalogKelas,
  PaginatedResponse,
  ReportPenumpang,
} from '@/types';
import { Button, Card, Modal, ConfirmDialog, Pagination, Badge } from '@/components/ui';
import { DataTable } from '@/components/common/DataTable';
import { SeriBadge, StatusBadge } from '@/components/common/Badges';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import {
  formatDate,
  formatDateTime,
  formatSigned,
  NAMA_BULAN,
  STATUS_REPORT_OPTIONS,
  toInputDate,
} from '@/utils/format';

export const ReportPenumpangPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') === 'AKAP' ? 'AKAP' : 'AKDP') as JenisTrayek;

  const [tab, setTab] = useState<JenisTrayek>(initialTab);
  const [viewMode, setViewMode] = useState<'SHEET' | 'LIST'>('SHEET');
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [sheetTanggal, setSheetTanggal] = useState<string>('2026-12-01');
  const activeGridRef = useRef<ReportGridHandle>(null);
  const [rows, setRows] = useState<ReportPenumpang[]>([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filterBulan, setFilterBulan] = useState(0);
  const [filterTahun, setFilterTahun] = useState(new Date().getFullYear());
  const [filterStatus, setFilterStatus] = useState('');
  const [filterAnomali, setFilterAnomali] = useState('');
  const [page, setPage] = useState(1);

  const [armadas, setArmadas] = useState<Armada[]>([]);
  const [katalogKelas, setKatalogKelas] = useState<KatalogKelas[]>([]);
  const [jenisPelanggaranList, setJenisPelanggaranList] = useState<string[]>([
    'Menaikkan Sewa',
    'Penumpang Tidak Tercatat',
    'Tidak Ada Surat Jalan',
    'Tidak Sesuai Manifest',
    'Manipulasi Data Penumpang',
    'Tidak Mengikuti SOP',
    'Pelanggaran Lainnya',
  ]);

  const [detailData, setDetailData] = useState<ReportPenumpang | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReportPenumpang | null>(null);

  // Eskalasi Pelanggaran Modal
  const [escalateTarget, setEscalateTarget] = useState<ReportPenumpang | null>(null);
  const [escForm, setEscForm] = useState({
    jenisPelanggaran: 'Menaikkan Sewa',
    lokasiKejadian: '',
    jumlahPenumpangTerkait: 0,
    findingReport: '',
    actionPlan: 'Melakukan klarifikasi kepada sopir, pemeriksaan ulang rekaman CCTV, dan koordinasi operasional/SDM.',
  });
  const [escalating, setEscalating] = useState(false);

  const loadMasters = async () => {
    try {
      const [aRes, sRes, kRes] = await Promise.all([
        api.get<PaginatedResponse<Armada>>('/armada', { params: { all: 'true' } }),
        api.get<{ map: Record<string, unknown> }>('/settings'),
        api.get<{ data: KatalogKelas[] }>('/katalog-kelas').catch(() => ({ data: { data: [] as KatalogKelas[] } })),
      ]);
      setArmadas(aRes.data.data);
      setKatalogKelas(kRes.data.data || []);
      if (Array.isArray(sRes.data.map?.jenis_pelanggaran)) {
        setJenisPelanggaranList(sRes.data.map.jenis_pelanggaran as string[]);
      }
    } catch {
      // ignore
    }
  };

  const loadReports = async () => {
    setLoading(true);
    try {
      const res = await api.get<PaginatedResponse<ReportPenumpang>>('/report-penumpang', {
        params: {
          jenisTrayek: tab,
          page,
          limit: 12,
          search: search.trim() || undefined,
          bulan: filterBulan > 0 ? filterBulan : undefined,
          tahun: filterTahun || undefined,
          statusReport: filterStatus || undefined,
          tingkatAnomali: filterAnomali || undefined,
        },
      });
      setRows(res.data.data);
      setMeta(res.data.meta);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMasters();
  }, []);

  useEffect(() => {
    loadReports();
  }, [tab, page, filterBulan, filterTahun, filterStatus, filterAnomali]);

  const handleSwitchTab = async (nextTab: JenisTrayek) => {
    if (nextTab === tab) return;
    if (viewMode === 'SHEET') {
      await activeGridRef.current?.flushSave();
    }
    setTab(nextTab);
    setPage(1);
    setSearchParams({ tab: nextTab });
  };

  const handleSwitchViewMode = async (nextMode: 'SHEET' | 'LIST') => {
    if (nextMode === viewMode) return;
    if (viewMode === 'SHEET' && nextMode === 'LIST') {
      await activeGridRef.current?.flushSave();
      setViewMode('LIST');
      loadReports();
      return;
    }
    setViewMode(nextMode);
  };

  const openDetail = async (r: ReportPenumpang) => {
    try {
      const res = await api.get<{ data: ReportPenumpang }>(`/report-penumpang/${r.id}`);
      setDetailData(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const openEscalate = (r: ReportPenumpang) => {
    setEscalateTarget(r);
    setEscForm({
      jenisPelanggaran: r.selisihCctvManifest > 0 ? 'Penumpang Tidak Tercatat' : 'Tidak Sesuai Manifest',
      lokasiKejadian: r.trayek.namaTrayek,
      jumlahPenumpangTerkait: Math.max(0, r.selisihCctvManifest),
      findingReport:
        r.selisihCctvManifest > 0
          ? `Ditemukan indikasi ${r.selisihCctvManifest} penumpang naik di luar loket dan tidak tercantum dalam manifest.`
          : 'Ditemukan ketidaksesuaian operasional pada hasil monitoring CCTV.',
      actionPlan: 'Melakukan klarifikasi kepada sopir, pemeriksaan ulang rekaman CCTV, dan koordinasi operasional/SDM.',
    });
  };

  const handleEscalateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escalateTarget) return;
    setEscalating(true);
    try {
      const res = await api.post(`/report-penumpang/${escalateTarget.id}/escalate`, escForm);
      toast.success(`Berhasil dieskalasi ke Rekap Pelanggaran (${res.data.data.nomorLaporan}).`);
      setEscalateTarget(null);
      loadReports();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setEscalating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/report-penumpang/${deleteTarget.id}`);
      toast.success(`Report ${deleteTarget.nomorReport} berhasil dihapus.`);
      setDeleteTarget(null);
      loadReports();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !detailData) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('judul', file.name);
    try {
      await api.post(`/report-penumpang/${detailData.id}/attachments`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Lampiran berhasil diunggah.');
      const res = await api.get<{ data: ReportPenumpang }>(`/report-penumpang/${detailData.id}`);
      setDetailData(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const columns = useMemo<ColumnDef<ReportPenumpang, unknown>[]>(() => {
    const cols: ColumnDef<ReportPenumpang, unknown>[] = [
      {
        accessorKey: 'nomorReport',
        header: 'No. Report',
        cell: ({ row }) => (
          <div>
            <div className="font-mono text-[11px] font-bold text-tam-brown-900">{row.original.nomorReport}</div>
            <div className="text-[10px] text-tam-muted">{formatDate(row.original.tanggalPerjalanan)} • {row.original.jamKeberangkatan}</div>
          </div>
        ),
      },
      {
        id: 'armada',
        header: 'Armada & Rute',
        cell: ({ row }) => (
          <div>
            <div className="font-bold text-tam-brown-900 flex items-center gap-1.5">
              {row.original.isBackupArmada ? (
                <>
                  <span className="inline-flex items-center rounded bg-violet-100 border border-violet-300 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-800 uppercase">
                    BACKUP
                  </span>
                  <span>{row.original.backupArmadaLabel || 'Armada Backup'}</span>
                </>
              ) : (
                <>
                  {row.original.armada?.platNomor || '-'}
                  {tab === 'AKAP' && <SeriBadge kodeSeri={row.original.katalogKelas?.kodeSeri} warna={row.original.katalogKelas?.warnaBadge} />}
                </>
              )}
            </div>
            <div className="text-[10px] text-tam-muted">{row.original.trayek.kodeTrayek} • {row.original.namaSopir}</div>
          </div>
        ),
      },
      {
        id: 'counts',
        header: 'Loket / Man / CCTV',
        cell: ({ row }) => (
          <div className="font-mono text-xs whitespace-nowrap">
            <span className="text-stone-600">{row.original.totalLoket}</span> /{' '}
            <span className="font-semibold text-tam-brown-900">{row.original.totalManifest}</span> /{' '}
            <span className="font-bold text-tam-bronze-dark">{row.original.totalCctv}</span>
          </div>
        ),
      },
      {
        accessorKey: 'selisihCctvManifest',
        header: 'CCTV - Man',
        cell: ({ row }) => {
          const s = row.original.selisihCctvManifest;
          return (
            <span
              className={`font-mono font-bold text-xs px-2 py-0.5 rounded-md ${
                s > 0
                  ? 'bg-red-100 text-red-700'
                  : s < 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {formatSigned(s)}
            </span>
          );
        },
      },
      {
        accessorKey: 'tingkatAnomali',
        header: 'Anomali',
        cell: ({ row }) => <StatusBadge status={row.original.tingkatAnomali} />,
      },
      {
        accessorKey: 'statusReport',
        header: 'Status Report',
        cell: ({ row }) => <StatusBadge status={row.original.statusReport} />,
      },
      {
        id: 'actions',
        header: 'Aksi & Eskalasi',
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" title="Detail" onClick={() => openDetail(r)}>
                <Eye className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                title="Buka & Edit langsung di Sheet"
                onClick={() => {
                  setSheetTanggal(toInputDate(r.tanggalPerjalanan));
                  setViewMode('SHEET');
                }}
              >
                <Table2 className="h-3.5 w-3.5 text-tam-bronze" />
              </Button>
              {hasPermission('report.escalate') &&
                (r.pelanggaran ? (
                  <button
                    onClick={() => navigate(`/pelanggaran?tab=${r.jenisTrayek}`)}
                    className="inline-flex items-center gap-1 rounded-md bg-red-50 border border-red-200 px-2 py-1 text-[10px] font-bold text-red-700 hover:bg-red-100 whitespace-nowrap"
                    title="Lihat kasus pelanggaran"
                  >
                    <CheckCircle2 className="h-3 w-3" /> {r.pelanggaran.nomorLaporan}
                  </button>
                ) : (
                  <button
                    onClick={() => openEscalate(r)}
                    className="inline-flex items-center gap-1 rounded-md bg-tam-brown-800 px-2 py-1 text-[10px] font-semibold text-tam-gold-light hover:bg-tam-brown-700 whitespace-nowrap"
                  >
                    <ShieldAlert className="h-3 w-3" /> Buat Rekap Pelanggaran
                  </button>
                ))}
              {hasPermission('report.delete') && (
                <Button variant="ghost" size="icon" title="Hapus" onClick={() => setDeleteTarget(r)}>
                  <Trash2 className="h-3.5 w-3.5 text-red-600" />
                </Button>
              )}
            </div>
          );
        },
      },
    ];
    return cols;
  }, [tab, hasPermission, navigate]);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Report Penumpang {tab}</h2>
          <p className="text-xs text-tam-muted">
            Cocokkan data loket, manifest, dan pemantauan CCTV. Setiap perubahan otomatis memperbarui Laporan Okupansi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (viewMode === 'SHEET') {
                await activeGridRef.current?.flushSave();
                downloadBlob('/report-penumpang/export', `report-penumpang-${tab.toLowerCase()}-${sheetTanggal}.xlsx`, {
                  jenisTrayek: tab,
                  format: 'xlsx',
                  tanggal: sheetTanggal,
                });
              } else {
                downloadBlob('/report-penumpang/export', `report-penumpang-${tab.toLowerCase()}-${filterTahun}-${filterBulan || 'all'}.xlsx`, {
                  jenisTrayek: tab,
                  format: 'xlsx',
                  tahun: filterTahun,
                  bulan: filterBulan || undefined,
                  statusReport: filterStatus || undefined,
                  tingkatAnomali: filterAnomali || undefined,
                  search: search.trim() || undefined,
                });
              }
            }}
          >
            <Download className="h-3.5 w-3.5" /> Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (viewMode === 'SHEET') {
                await activeGridRef.current?.flushSave();
                downloadBlob('/report-penumpang/export', `report-penumpang-${tab.toLowerCase()}-${sheetTanggal}.pdf`, {
                  jenisTrayek: tab,
                  format: 'pdf',
                  tanggal: sheetTanggal,
                });
              } else {
                downloadBlob('/report-penumpang/export', `report-penumpang-${tab.toLowerCase()}-${filterTahun}-${filterBulan || 'all'}.pdf`, {
                  jenisTrayek: tab,
                  format: 'pdf',
                  tahun: filterTahun,
                  bulan: filterBulan || undefined,
                  statusReport: filterStatus || undefined,
                  tingkatAnomali: filterAnomali || undefined,
                  search: search.trim() || undefined,
                });
              }
            }}
          >
            <Download className="h-3.5 w-3.5" /> PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Cetak
          </Button>
        </div>
      </div>

      {/* Tabs + View Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-tam-sand no-print">
        <div className="flex gap-2">
          {(['AKDP', 'AKAP'] as JenisTrayek[]).map((t) => (
            <button
              key={t}
              onClick={() => handleSwitchTab(t)}
              className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
                tab === t
                  ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg'
                  : 'border-transparent text-tam-muted hover:text-tam-brown-800'
              }`}
            >
              Report Penumpang {t}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center rounded-xl border border-tam-sand bg-white p-1 mb-1">
          <button
            onClick={() => handleSwitchViewMode('SHEET')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === 'SHEET'
                ? 'bg-tam-brown-800 text-tam-gold-light shadow-sm'
                : 'text-tam-muted hover:text-tam-brown-900'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" /> Input Harian (Sheet)
          </button>
          <button
            onClick={() => handleSwitchViewMode('LIST')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === 'LIST'
                ? 'bg-tam-brown-800 text-tam-gold-light shadow-sm'
                : 'text-tam-muted hover:text-tam-brown-900'
            }`}
          >
            <List className="h-3.5 w-3.5" /> Daftar & Arsip Bulanan
          </button>
        </div>
      </div>

      {viewMode === 'SHEET' ? (
        tab === 'AKDP' ? (
          <ReportPenumpangDailyGrid
            ref={activeGridRef}
            jenisTrayek="AKDP"
            armadas={armadas}
            trayeks={[]}
            tanggal={sheetTanggal}
            onTanggalChange={setSheetTanggal}
            onEscalate={openEscalate}
            onSaved={() => {
              if (viewModeRef.current === 'LIST') loadReports();
            }}
          />
        ) : (
          <ReportPenumpangAkapGrid
            ref={activeGridRef}
            armadas={armadas}
            katalogKelas={katalogKelas}
            tanggal={sheetTanggal}
            onTanggalChange={setSheetTanggal}
            onEscalate={openEscalate}
            onSaved={() => {
              if (viewModeRef.current === 'LIST') loadReports();
            }}
          />
        )
      ) : (
      <Card className="p-4 space-y-4">
        <div className="print-only text-center mb-2">
          <div className="text-sm font-extrabold tracking-wide text-black">
            PT. TUNAS ANTARNUSA MUDA (PO TAM)
          </div>
          <div className="text-xs font-bold text-black">
            DAFTAR REPORT PENUMPANG {tab} — {filterBulan > 0 ? NAMA_BULAN[filterBulan].label.toUpperCase() : 'SEMUA BULAN'} {filterTahun}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 no-print">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadReports())}
              placeholder="Cari plat, sopir, no report, rute..."
              className="tam-input pl-9"
            />
          </div>
          <select value={filterBulan} onChange={(e) => { setFilterBulan(Number(e.target.value)); setPage(1); }} className="tam-input">
            {NAMA_BULAN.map((b) => (
              <option key={b.value} value={b.value}>{b.label}</option>
            ))}
          </select>
          <select value={filterTahun} onChange={(e) => { setFilterTahun(Number(e.target.value)); setPage(1); }} className="tam-input">
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }} className="tam-input">
            <option value="">Semua Status</option>
            {STATUS_REPORT_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select value={filterAnomali} onChange={(e) => { setFilterAnomali(e.target.value); setPage(1); }} className="tam-input">
            <option value="">Semua Anomali</option>
            <option value="NORMAL">Normal / Sesuai</option>
            <option value="PERLU_PEMERIKSAAN">Perlu Pemeriksaan</option>
            <option value="INDIKASI_PELANGGARAN">Indikasi Pelanggaran</option>
          </select>
        </div>

        <DataTable
          data={rows}
          columns={columns}
          loading={loading}
          emptyIcon={<ClipboardCheck className="h-6 w-6" />}
          emptyTitle={`Belum ada Report Penumpang ${tab}`}
        />
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
      </Card>
      )}

      {/* Detail Modal */}
      <Modal
        open={!!detailData}
        onClose={() => setDetailData(null)}
        title={`Detail ${detailData?.nomorReport || ''}`}
        subtitle={detailData ? `${detailData.isBackupArmada ? `[BACKUP] ${detailData.backupArmadaLabel || ''}` : (detailData.armada?.platNomor || '-')} — ${detailData.trayek.namaTrayek}` : ''}
        size="xl"
      >
        {detailData && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-tam-canvas rounded-xl p-3.5 border border-tam-sand">
              <div><span className="text-tam-muted block">Tanggal / Jam</span><strong>{formatDate(detailData.tanggalPerjalanan)} • {detailData.jamKeberangkatan}</strong></div>
              <div><span className="text-tam-muted block">Sopir / Crew</span><strong>{detailData.namaSopir} {detailData.namaCrew ? `/ ${detailData.namaCrew}` : ''}</strong></div>
              <div><span className="text-tam-muted block">PIC Monitoring</span><strong>{detailData.picMonitoringNama}</strong></div>
              <div><span className="text-tam-muted block mb-0.5">Status</span><StatusBadge status={detailData.statusReport} /></div>
            </div>

            {detailData.indikasiPesan && (
              <div className={`rounded-xl border px-3.5 py-2.5 font-semibold ${detailData.tingkatAnomali === 'INDIKASI_PELANGGARAN' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                {detailData.indikasiPesan}
              </div>
            )}

            <table className="w-full border border-tam-sand rounded-xl overflow-hidden">
              <thead className="bg-tam-canvas text-tam-brown-800">
                <tr>
                  <th className="px-3 py-2 text-left">Titik</th>
                  <th className="px-3 py-2 text-right">Loket</th>
                  <th className="px-3 py-2 text-right">Manifest</th>
                  <th className="px-3 py-2 text-right">CCTV</th>
                  <th className="px-3 py-2 text-right">CCTV - Man</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tam-sand/70">
                {detailData.titiks.map((t) => (
                  <tr key={t.urutan}>
                    <td className="px-3 py-2">{t.namaTitik} {t.isTransit && <Badge variant="gold">Transit</Badge>}</td>
                    <td className="px-3 py-2 text-right font-mono">{t.jumlahLoket}</td>
                    <td className="px-3 py-2 text-right font-mono">{t.jumlahManifest}</td>
                    <td className="px-3 py-2 text-right font-mono">{t.jumlahCctv}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{formatSigned(t.selisihCctvManifest || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex items-center justify-between border-t border-tam-sand pt-3">
              <h4 className="font-bold text-tam-brown-900 flex items-center gap-1.5"><Paperclip className="h-3.5 w-3.5 text-tam-bronze" /> Lampiran & Riwayat</h4>
              {hasPermission('report.update') && (
                <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-tam-sand bg-white px-2.5 py-1.5 font-semibold text-tam-brown-800 hover:bg-tam-canvas">
                  <Plus className="h-3.5 w-3.5" /> Upload Lampiran PDF/Foto
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" onChange={handleAttachmentUpload} />
                </label>
              )}
            </div>
            <div className="divide-y divide-tam-sand/70 border border-tam-sand rounded-xl max-h-48 overflow-y-auto">
              {(detailData.details || []).map((d) => (
                <div key={d.id} className="px-3 py-2 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-tam-brown-900">{d.judul}</div>
                    <div className="text-[11px] text-stone-600">{d.catatan}</div>
                    <div className="text-[10px] text-tam-muted">{d.createdByNama} • {formatDateTime(d.createdAt)}</div>
                  </div>
                  {d.tipe === 'ATTACHMENT' && (
                    <Button variant="outline" size="sm" onClick={() => downloadBlob(`/report-penumpang/attachments/${d.id}/download`, d.fileName || 'lampiran')}>
                      Unduh
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Escalate to Pelanggaran Modal */}
      <Modal
        open={!!escalateTarget}
        onClose={() => setEscalateTarget(null)}
        title="Buat Rekap Pelanggaran (Eskalasi)"
        subtitle={escalateTarget ? `Data perjalanan ${escalateTarget.nomorReport} — ${escalateTarget.armada?.platNomor || escalateTarget.backupArmadaLabel || 'BACKUP'} terisi otomatis.` : ''}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setEscalateTarget(null)}>Batal</Button>
            <Button variant="danger" onClick={handleEscalateSubmit} loading={escalating}>Kirim ke Rekap Pelanggaran</Button>
          </>
        }
      >
        {escalateTarget && (
          <form onSubmit={handleEscalateSubmit} className="space-y-3">
            <div className="rounded-xl bg-tam-canvas border border-tam-sand p-3 text-xs grid grid-cols-2 gap-2">
              <div><span className="text-tam-muted">Plat:</span> <strong>{escalateTarget.armada?.platNomor || escalateTarget.backupArmadaLabel || 'BACKUP'}</strong></div>
              <div><span className="text-tam-muted">Rute:</span> <strong>{escalateTarget.trayek.kodeTrayek}</strong></div>
              <div><span className="text-tam-muted">Sopir:</span> <strong>{escalateTarget.namaSopir}</strong></div>
              <div><span className="text-tam-muted">Selisih CCTV-Man:</span> <strong className="text-red-700">{formatSigned(escalateTarget.selisihCctvManifest)}</strong></div>
            </div>
            <div>
              <label className="tam-label">Jenis Pelanggaran *</label>
              <select value={escForm.jenisPelanggaran} onChange={(e) => setEscForm({ ...escForm, jenisPelanggaran: e.target.value })} className="tam-input">
                {jenisPelanggaranList.map((j) => (
                  <option key={j} value={j}>{j}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="tam-label">Jumlah Penumpang Terkait</label>
                <input type="number" min={0} value={escForm.jumlahPenumpangTerkait} onChange={(e) => setEscForm({ ...escForm, jumlahPenumpangTerkait: Number(e.target.value) })} className="tam-input" />
              </div>
              <div>
                <label className="tam-label">Lokasi Kejadian</label>
                <input value={escForm.lokasiKejadian} onChange={(e) => setEscForm({ ...escForm, lokasiKejadian: e.target.value })} className="tam-input" />
              </div>
            </div>
            <div>
              <label className="tam-label">Finding Report *</label>
              <textarea required rows={3} value={escForm.findingReport} onChange={(e) => setEscForm({ ...escForm, findingReport: e.target.value })} className="tam-input" />
            </div>
            <div>
              <label className="tam-label">Action Plan *</label>
              <textarea required rows={2} value={escForm.actionPlan} onChange={(e) => setEscForm({ ...escForm, actionPlan: e.target.value })} className="tam-input" />
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Report Penumpang"
        description={`Yakin ingin menghapus ${deleteTarget?.nomorReport}? Data okupansi akan dihitung ulang secara otomatis.`}
        confirmLabel="Ya, Hapus"
      />
    </div>
  );
};
