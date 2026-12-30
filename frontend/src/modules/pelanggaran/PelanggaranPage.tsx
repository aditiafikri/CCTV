import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ColumnDef } from '@tanstack/react-table';
import { ShieldAlert, Plus, Search, Eye, Pencil, Download, Printer, Clock } from 'lucide-react';
import { api, getApiError, downloadBlob } from '@/services/api';
import { Armada, JenisTrayek, PaginatedResponse, Pelanggaran, StatusPelanggaran } from '@/types';
import { Button, Card, Modal, Pagination, Badge } from '@/components/ui';
import { DataTable } from '@/components/common/DataTable';
import { SeriBadge, StatusBadge } from '@/components/common/Badges';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import { formatDate, formatDateTime, formatSigned, STATUS_PELANGGARAN_OPTIONS, toInputDate } from '@/utils/format';

export const PelanggaranPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') === 'AKAP' ? 'AKAP' : 'AKDP') as JenisTrayek;

  const [tab, setTab] = useState<JenisTrayek>(initialTab);
  const [rows, setRows] = useState<Pelanggaran[]>([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [page, setPage] = useState(1);

  const [armadas, setArmadas] = useState<Armada[]>([]);
  const [jenisList, setJenisList] = useState<string[]>([
    'Menaikkan Sewa', 'Penumpang Tidak Tercatat', 'Tidak Ada Surat Jalan', 'Tidak Sesuai Manifest',
    'Manipulasi Data Penumpang', 'Tidak Mengikuti SOP', 'Pelanggaran Lainnya',
  ]);
  const [resultList, setResultList] = useState<string[]>([
    'SP1', 'SP2', 'Denda', 'Pembinaan', 'Teguran', 'Tidak Terbukti', 'Penyelesaian Lainnya',
  ]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Pelanggaran | null>(null);
  const [saving, setSaving] = useState(false);
  const [detailData, setDetailData] = useState<Pelanggaran | null>(null);

  const [timelineForm, setTimelineForm] = useState({
    status: '' as StatusPelanggaran | '',
    result: '',
    catatan: '',
    file: null as File | null,
  });
  const [addingTimeline, setAddingTimeline] = useState(false);

  const [form, setForm] = useState({
    armadaId: '',
    namaSopir: '',
    namaCrew: '',
    tanggalKejadian: toInputDate(),
    jamKeberangkatan: '08:00',
    jenisPelanggaran: 'Menaikkan Sewa',
    jumlahPenumpangTerkait: 0,
    lokasiKejadian: '',
    selisihPenumpang: 0,
    findingReport: '',
    actionPlan: '',
    result: '',
    status: 'BELUM_SELESAI' as StatusPelanggaran,
  });

  useEffect(() => {
    Promise.all([
      api.get<PaginatedResponse<Armada>>('/armada', { params: { all: 'true' } }),
      api.get<{ map: Record<string, unknown> }>('/settings'),
    ])
      .then(([aRes, sRes]) => {
        setArmadas(aRes.data.data);
        if (Array.isArray(sRes.data.map?.jenis_pelanggaran)) setJenisList(sRes.data.map.jenis_pelanggaran as string[]);
        if (Array.isArray(sRes.data.map?.result_pelanggaran)) setResultList(sRes.data.map.result_pelanggaran as string[]);
      })
      .catch(() => undefined);
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get<PaginatedResponse<Pelanggaran>>('/pelanggaran', {
        params: {
          jenisTrayek: tab,
          status: filterStatus || undefined,
          search: search.trim() || undefined,
          page,
          limit: 12,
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
    loadData();
  }, [tab, page, filterStatus]);

  const tabArmadas = armadas.filter((a) => a.jenisTrayek === tab);

  const openCreate = () => {
    setEditing(null);
    const first = tabArmadas[0];
    setForm({
      armadaId: first ? String(first.id) : '',
      namaSopir: '',
      namaCrew: '',
      tanggalKejadian: toInputDate(),
      jamKeberangkatan: '08:00',
      jenisPelanggaran: jenisList[0] || 'Menaikkan Sewa',
      jumlahPenumpangTerkait: 0,
      lokasiKejadian: '',
      selisihPenumpang: 0,
      findingReport: '',
      actionPlan: '',
      result: '',
      status: 'BELUM_SELESAI',
    });
    setFormOpen(true);
  };

  const openEdit = (p: Pelanggaran) => {
    setEditing(p);
    setForm({
      armadaId: String(p.armadaId),
      namaSopir: p.namaSopir,
      namaCrew: p.namaCrew || '',
      tanggalKejadian: toInputDate(p.tanggalKejadian),
      jamKeberangkatan: p.jamKeberangkatan || '',
      jenisPelanggaran: p.jenisPelanggaran,
      jumlahPenumpangTerkait: p.jumlahPenumpangTerkait,
      lokasiKejadian: p.lokasiKejadian || '',
      selisihPenumpang: p.selisihPenumpang,
      findingReport: p.findingReport,
      actionPlan: p.actionPlan,
      result: p.result || '',
      status: p.status,
    });
    setFormOpen(true);
  };

  const openDetail = async (id: number) => {
    try {
      const res = await api.get<{ data: Pelanggaran }>(`/pelanggaran/${id}`);
      setDetailData(res.data.data);
      setTimelineForm({
        status: res.data.data.status,
        result: res.data.data.result || '',
        catatan: '',
        file: null,
      });
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, armadaId: Number(form.armadaId), result: form.result || null };
      if (editing) {
        await api.put(`/pelanggaran/${editing.id}`, payload);
        toast.success('Rekap pelanggaran berhasil diperbarui.');
      } else {
        await api.post('/pelanggaran', payload);
        toast.success('Laporan pelanggaran baru berhasil dibuat.');
      }
      setFormOpen(false);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddTimeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailData || !timelineForm.catatan.trim()) return;
    setAddingTimeline(true);
    try {
      const fd = new FormData();
      if (timelineForm.status) fd.append('status', timelineForm.status);
      if (timelineForm.result) fd.append('result', timelineForm.result);
      fd.append('catatan', timelineForm.catatan);
      if (timelineForm.file) fd.append('file', timelineForm.file);

      await api.post(`/pelanggaran/${detailData.id}/timeline`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Catatan tindak lanjut ditambahkan ke timeline.');
      openDetail(detailData.id);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setAddingTimeline(false);
    }
  };

  const columns = useMemo<ColumnDef<Pelanggaran, unknown>[]>(() => [
    {
      accessorKey: 'nomorLaporan',
      header: 'No. Laporan',
      cell: ({ row }) => (
        <div>
          <div className="font-mono text-[11px] font-bold text-tam-brown-900">{row.original.nomorLaporan}</div>
          <div className="text-[10px] text-tam-muted">{formatDate(row.original.tanggalKejadian)}</div>
        </div>
      ),
    },
    {
      id: 'armada',
      header: 'Armada & Sopir',
      cell: ({ row }) => (
        <div>
          <div className="font-bold text-tam-brown-900 flex items-center gap-1.5">
            {row.original.armada.platNomor}
            {tab === 'AKAP' && <SeriBadge kodeSeri={row.original.katalogKelas?.kodeSeri} warna={row.original.katalogKelas?.warnaBadge} />}
          </div>
          <div className="text-[10px] text-tam-muted">{row.original.trayek.kodeTrayek} • {row.original.namaSopir}</div>
        </div>
      ),
    },
    {
      accessorKey: 'jenisPelanggaran',
      header: 'Jenis Pelanggaran',
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-red-700">{row.original.jenisPelanggaran}</div>
          {row.original.selisihPenumpang !== 0 && (
            <div className="text-[10px] text-tam-muted">Selisih: {formatSigned(row.original.selisihPenumpang)} pnp</div>
          )}
        </div>
      ),
    },
    { accessorKey: 'picMonitoringNama', header: 'PIC' },
    {
      accessorKey: 'result',
      header: 'Result',
      cell: ({ row }) => (row.original.result ? <Badge variant="brown">{row.original.result}</Badge> : <span className="text-stone-400">-</span>),
    },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" title="Detail & Timeline" onClick={() => openDetail(row.original.id)}>
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {hasPermission('pelanggaran.update') && (
            <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(row.original)}>
              <Pencil className="h-3.5 w-3.5 text-tam-bronze" />
            </Button>
          )}
        </div>
      ),
    },
  ], [tab, hasPermission]);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Rekap Pelanggaran {tab}</h2>
          <p className="text-xs text-tam-muted">
            Kelola temuan pelanggaran operasional, finding report, action plan, hasil tindak lanjut, dan timeline kasus.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <Button variant="outline" size="sm" onClick={() => downloadBlob('/pelanggaran/export', `rekap-pelanggaran-${tab}.xlsx`, { jenisTrayek: tab, format: 'xlsx' })}>
            <Download className="h-3.5 w-3.5" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadBlob('/pelanggaran/export', `rekap-pelanggaran-${tab}.pdf`, { jenisTrayek: tab, format: 'pdf' })}>
            <Download className="h-3.5 w-3.5" /> PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Cetak
          </Button>
          {hasPermission('pelanggaran.create') && (
            <Button variant="gold" size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> Tambah Pelanggaran {tab}
            </Button>
          )}
        </div>
      </div>

      <div className="flex gap-2 border-b border-tam-sand no-print">
        {(['AKDP', 'AKAP'] as JenisTrayek[]).map((t) => (
          <button
            key={t}
            onClick={() => {
              setTab(t);
              setPage(1);
              setSearchParams({ tab: t });
            }}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
              tab === t ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg' : 'border-transparent text-tam-muted hover:text-tam-brown-800'
            }`}
          >
            Pelanggaran {t}
          </button>
        ))}
      </div>

      <Card className="p-4 space-y-4">
        <div className="print-only text-center mb-2">
          <div className="text-sm font-extrabold tracking-wide text-black">
            PT. TUNAS ANTARNUSA MUDA (PO TAM)
          </div>
          <div className="text-xs font-bold text-black">
            REKAP PELANGGARAN OPERASIONAL {tab}
          </div>
        </div>
        <div className="flex flex-col md:flex-row gap-2.5 no-print">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadData())}
              placeholder="Cari nomor laporan, plat, sopir, jenis pelanggaran..."
              className="tam-input pl-9"
            />
          </div>
          <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }} className="tam-input md:w-52">
            <option value="">Semua Status</option>
            {STATUS_PELANGGARAN_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <Button variant="primary" size="sm" onClick={() => { setPage(1); loadData(); }}>Filter</Button>
        </div>

        <DataTable data={rows} columns={columns} loading={loading} emptyIcon={<ShieldAlert className="h-6 w-6" />} emptyTitle={`Belum ada pelanggaran ${tab}`} />
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
      </Card>

      {/* Form Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.nomorLaporan}` : `Tambah Pelanggaran ${tab}`}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleSubmit} loading={saving}>Simpan Pelanggaran</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="tam-label">Armada *</label>
            <select required disabled={!!editing} value={form.armadaId} onChange={(e) => setForm({ ...form, armadaId: e.target.value })} className="tam-input">
              {tabArmadas.map((a) => (
                <option key={a.id} value={a.id}>{a.platNomor} — {a.namaArmada}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="tam-label">Jenis Pelanggaran *</label>
            <select value={form.jenisPelanggaran} onChange={(e) => setForm({ ...form, jenisPelanggaran: e.target.value })} className="tam-input">
              {jenisList.map((j) => (
                <option key={j} value={j}>{j}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="tam-label">Nama Sopir *</label>
            <input required value={form.namaSopir} onChange={(e) => setForm({ ...form, namaSopir: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Nama Kernet / Crew</label>
            <input value={form.namaCrew} onChange={(e) => setForm({ ...form, namaCrew: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Tanggal Kejadian *</label>
            <input required type="date" value={form.tanggalKejadian} onChange={(e) => setForm({ ...form, tanggalKejadian: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Jam Keberangkatan</label>
            <input type="time" value={form.jamKeberangkatan} onChange={(e) => setForm({ ...form, jamKeberangkatan: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Jumlah Penumpang Terkait</label>
            <input type="number" min={0} value={form.jumlahPenumpangTerkait} onChange={(e) => setForm({ ...form, jumlahPenumpangTerkait: Number(e.target.value) })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Lokasi / Titik Kejadian</label>
            <input value={form.lokasiKejadian} onChange={(e) => setForm({ ...form, lokasiKejadian: e.target.value })} className="tam-input" />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Finding Report *</label>
            <textarea required rows={3} value={form.findingReport} onChange={(e) => setForm({ ...form, findingReport: e.target.value })} className="tam-input" />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Action Plan *</label>
            <textarea required rows={2} value={form.actionPlan} onChange={(e) => setForm({ ...form, actionPlan: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Result (Hasil Tindak Lanjut)</label>
            <select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} className="tam-input">
              <option value="">-- Belum Ada Result --</option>
              {resultList.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="tam-label">Status Pelanggaran</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StatusPelanggaran })} className="tam-input">
              {STATUS_PELANGGARAN_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
        </form>
      </Modal>

      {/* Detail + Timeline Modal */}
      <Modal
        open={!!detailData}
        onClose={() => setDetailData(null)}
        title={`Kasus ${detailData?.nomorLaporan || ''}`}
        subtitle={detailData ? `${detailData.armada.platNomor} • ${detailData.jenisPelanggaran}` : ''}
        size="xl"
      >
        {detailData && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 text-xs">
            <div className="lg:col-span-3 space-y-3">
              <div className="bg-tam-canvas rounded-xl p-4 border border-tam-sand grid grid-cols-2 gap-3">
                <div><span className="text-tam-muted block">Armada / Rute</span><strong>{detailData.armada.platNomor} ({detailData.trayek.kodeTrayek})</strong></div>
                <div><span className="text-tam-muted block">Sopir / Crew</span><strong>{detailData.namaSopir} {detailData.namaCrew ? `/ ${detailData.namaCrew}` : ''}</strong></div>
                <div><span className="text-tam-muted block">Status</span><StatusBadge status={detailData.status} /></div>
                <div><span className="text-tam-muted block">Result</span><strong>{detailData.result || '-'}</strong></div>
                {detailData.reportPenumpang && (
                  <div className="col-span-2"><span className="text-tam-muted">Sumber Report:</span> <strong>{detailData.reportPenumpang.nomorReport}</strong></div>
                )}
              </div>
              <div className="border border-tam-sand rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-tam-brown-900">Finding Report</div>
                <p className="text-stone-700 leading-relaxed">{detailData.findingReport}</p>
              </div>
              <div className="border border-tam-sand rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-tam-brown-900">Action Plan</div>
                <p className="text-stone-700 leading-relaxed">{detailData.actionPlan}</p>
              </div>
              {(detailData.buktiLinks || []).length > 0 && (
                <div className="border border-tam-sand rounded-xl p-3.5 space-y-2">
                  <div className="font-bold text-tam-brown-900">Bukti CCTV Terkait</div>
                  {detailData.buktiLinks!.map((bl) => (
                    <div key={bl.buktiCctv.id} className="flex items-center justify-between bg-tam-gold-soft/40 rounded-lg px-3 py-2">
                      <span><strong>{bl.buktiCctv.kodeBukti}</strong> — {bl.buktiCctv.judul}</span>
                      {bl.buktiCctv.shareTokens?.[0] && (
                        <a href={`/bukti/${bl.buktiCctv.shareTokens[0].token}`} target="_blank" rel="noreferrer" className="text-tam-bronze font-bold underline">
                          Buka Link Publik
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-2 space-y-3">
              <div className="flex items-center gap-1.5 font-bold text-tam-brown-900">
                <Clock className="h-4 w-4 text-tam-bronze" /> Timeline Penanganan
              </div>

              {hasPermission('pelanggaran.update') && (
                <form onSubmit={handleAddTimeline} className="border border-tam-sand rounded-xl p-3 bg-tam-canvas space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <select value={timelineForm.status} onChange={(e) => setTimelineForm({ ...timelineForm, status: e.target.value as StatusPelanggaran })} className="tam-input py-1.5 text-xs">
                      {STATUS_PELANGGARAN_OPTIONS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                    <select value={timelineForm.result} onChange={(e) => setTimelineForm({ ...timelineForm, result: e.target.value })} className="tam-input py-1.5 text-xs">
                      <option value="">Result (opsional)</option>
                      {resultList.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <textarea required rows={2} value={timelineForm.catatan} onChange={(e) => setTimelineForm({ ...timelineForm, catatan: e.target.value })} placeholder="Tambah catatan tindak lanjut..." className="tam-input text-xs" />
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setTimelineForm({ ...timelineForm, file: e.target.files?.[0] || null })} className="text-[11px] w-full" />
                  <Button type="submit" size="sm" variant="primary" loading={addingTimeline} className="w-full">
                    Tambah Catatan Timeline
                  </Button>
                </form>
              )}

              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(detailData.histories || []).map((h) => (
                  <div key={h.id} className="relative pl-4 border-l-2 border-tam-gold">
                    <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-tam-brown-800" />
                    <div className="font-bold text-tam-brown-900">
                      {h.statusSesudah ? h.statusSesudah.replace(/_/g, ' ') : h.action}
                    </div>
                    <p className="text-stone-700 mt-0.5">{h.catatan}</p>
                    {h.fileName && (
                      <button
                        type="button"
                        onClick={() => downloadBlob(`/pelanggaran/timeline/${h.id}/download`, h.fileName!)}
                        className="text-tam-bronze underline font-semibold mt-0.5 block"
                      >
                        📎 {h.fileName}
                      </button>
                    )}
                    <div className="text-[10px] text-tam-muted mt-0.5">{h.createdByNama} • {formatDateTime(h.createdAt)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
