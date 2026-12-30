import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ColumnDef } from '@tanstack/react-table';
import { Wrench, Plus, Search, Eye, Pencil, Archive, CheckCircle2, Camera } from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { Armada, JenisTrayek, MaintenanceCctv, PaginatedResponse, StatusMaintenance } from '@/types';
import { Button, Card, Modal, Pagination } from '@/components/ui';
import { DataTable } from '@/components/common/DataTable';
import { SeriBadge, StatusBadge } from '@/components/common/Badges';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import { formatDate, formatDateTime, STATUS_MAINTENANCE_OPTIONS, toInputDate } from '@/utils/format';

type MaintTab = 'AKDP' | 'AKAP' | 'ARSIP';

export const MaintenanceCctvPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initTab = (searchParams.get('tab') === 'AKAP' ? 'AKAP' : searchParams.get('tab') === 'ARSIP' ? 'ARSIP' : 'AKDP') as MaintTab;

  const [tab, setTab] = useState<MaintTab>(initTab);
  const [rows, setRows] = useState<MaintenanceCctv[]>([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [page, setPage] = useState(1);

  const [armadas, setArmadas] = useState<Armada[]>([]);
  const [jenisMasalahList, setJenisMasalahList] = useState<string[]>([
    'Reposisi Cam',
    'GPS Tidak Update',
    'Trackvision Offline',
    'CCTV Mati',
    'Kamera Tidak Berfungsi',
    'Harddisk Tidak Merekam',
    'Rekaman Tidak Bisa Dibuka',
    'Koneksi CCTV Bermasalah',
    'Kamera Tidak Terhubung',
    'Masalah Lainnya',
  ]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceCctv | null>(null);
  const [saving, setSaving] = useState(false);
  const [detailData, setDetailData] = useState<MaintenanceCctv | null>(null);

  // Modal verifikasi Complete wajib
  const [completeTarget, setCompleteTarget] = useState<MaintenanceCctv | null>(null);
  const [completeForm, setCompleteForm] = useState({
    verifikatorNama: '',
    catatanVerifikasi: '',
    confirmedNormal: false,
    tanggalSelesai: toInputDate(),
  });

  const [form, setForm] = useState({
    armadaId: '',
    jenisMasalah: 'CCTV Mati',
    tanggalLaporan: toInputDate(),
    teknisiPic: '',
    tanggalVisit: '',
    keterangan: '',
    catatanTeknisi: '',
    status: 'PENDING' as StatusMaintenance,
  });

  useEffect(() => {
    Promise.all([
      api.get<PaginatedResponse<Armada>>('/armada', { params: { all: 'true' } }),
      api.get<{ map: Record<string, unknown> }>('/settings'),
    ])
      .then(([aRes, sRes]) => {
        setArmadas(aRes.data.data);
        if (Array.isArray(sRes.data.map?.jenis_masalah_cctv)) {
          setJenisMasalahList(sRes.data.map.jenis_masalah_cctv as string[]);
        }
      })
      .catch(() => undefined);
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get<PaginatedResponse<MaintenanceCctv>>('/maintenance-cctv', {
        params: {
          archived: tab === 'ARSIP',
          jenisTrayek: tab === 'ARSIP' ? undefined : tab,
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

  const openCreate = () => {
    setEditing(null);
    const j: JenisTrayek = tab === 'AKAP' ? 'AKAP' : 'AKDP';
    const first = armadas.find((a) => a.jenisTrayek === j);
    setForm({
      armadaId: first ? String(first.id) : '',
      jenisMasalah: jenisMasalahList[0] || 'CCTV Mati',
      tanggalLaporan: toInputDate(),
      teknisiPic: '',
      tanggalVisit: '',
      keterangan: '',
      catatanTeknisi: '',
      status: 'PENDING',
    });
    setFormOpen(true);
  };

  const openEdit = (m: MaintenanceCctv) => {
    setEditing(m);
    setForm({
      armadaId: String(m.armadaId),
      jenisMasalah: m.jenisMasalah,
      tanggalLaporan: toInputDate(m.tanggalLaporan),
      teknisiPic: m.teknisiPic,
      tanggalVisit: m.tanggalVisit ? toInputDate(m.tanggalVisit) : '',
      keterangan: m.keterangan,
      catatanTeknisi: m.catatanTeknisi || '',
      status: m.status,
    });
    setFormOpen(true);
  };

  const openDetail = async (m: MaintenanceCctv) => {
    try {
      const res = await api.get<{ data: MaintenanceCctv }>(`/maintenance-cctv/${m.id}`);
      setDetailData(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const openComplete = (m: MaintenanceCctv) => {
    setCompleteTarget(m);
    setCompleteForm({
      verifikatorNama: user?.fullName || '',
      catatanVerifikasi: 'Seluruh kamera CCTV sudah diperiksa, merekam dengan baik, dan dipastikan normal.',
      confirmedNormal: false,
      tanggalSelesai: toInputDate(),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.status === 'COMPLETE' && editing && editing.status !== 'COMPLETE') {
      setFormOpen(false);
      openComplete(editing);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        armadaId: Number(form.armadaId),
        tanggalVisit: form.tanggalVisit || null,
      };
      if (editing) {
        await api.put(`/maintenance-cctv/${editing.id}`, payload);
        toast.success('Laporan maintenance berhasil diperbarui.');
      } else {
        await api.post('/maintenance-cctv', payload);
        toast.success('Laporan kerusakan CCTV baru ditambahkan ke antrean aktif.');
      }
      setFormOpen(false);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    if (!completeForm.confirmedNormal) {
      toast.warning('Wajib centang konfirmasi bahwa CCTV sudah dipastikan normal.');
      return;
    }
    try {
      await api.post(`/maintenance-cctv/${completeTarget.id}/complete`, completeForm);
      toast.success('Maintenance selesai diverifikasi. Anda sekarang dapat mengarsipkannya.');
      setCompleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleArchive = async (m: MaintenanceCctv) => {
    try {
      await api.post(`/maintenance-cctv/${m.id}/archive`);
      toast.success(`Laporan ${m.nomorLaporan} dipindahkan ke Riwayat Maintenance (Arsip).`);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleUploadPhoto = async (tipe: 'kondisi' | 'perbaikan', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !detailData) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('tipe', tipe);
    try {
      await api.post(`/maintenance-cctv/${detailData.id}/photos`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(`Foto ${tipe} berhasil diunggah.`);
      openDetail(detailData);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const selectableArmadas = tab === 'ARSIP' ? armadas : armadas.filter((a) => a.jenisTrayek === tab);

  const columns = useMemo<ColumnDef<MaintenanceCctv, unknown>[]>(() => {
    const cols: ColumnDef<MaintenanceCctv, unknown>[] = [
      {
        accessorKey: 'nomorLaporan',
        header: 'No. Laporan',
        cell: ({ row }) => (
          <div>
            <div className="font-mono text-[11px] font-bold text-tam-brown-900">{row.original.nomorLaporan}</div>
            <div className="text-[10px] text-tam-muted">{formatDate(row.original.tanggalLaporan)}</div>
          </div>
        ),
      },
      {
        id: 'armada',
        header: 'Armada',
        cell: ({ row }) => (
          <div>
            <div className="font-bold text-tam-brown-900 flex items-center gap-1.5">
              {row.original.armada.platNomor}
              {(tab === 'AKAP' || (tab === 'ARSIP' && row.original.jenisTrayek === 'AKAP')) && (
                <SeriBadge kodeSeri={row.original.kelas?.kodeSeri} warna={row.original.kelas?.warnaBadge} />
              )}
            </div>
            <div className="text-[10px] text-tam-muted">{row.original.armada.namaArmada} • {row.original.armada.trayek?.kodeTrayek}</div>
          </div>
        ),
      },
      { accessorKey: 'jenisMasalah', header: 'Jenis Masalah', cell: ({ row }) => <span className="font-semibold text-red-700">{row.original.jenisMasalah}</span> },
      { accessorKey: 'teknisiPic', header: 'Teknisi / PIC' },
      { accessorKey: 'tanggalVisit', header: 'Tgl Visit', cell: ({ row }) => formatDate(row.original.tanggalVisit) },
      { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" title="Detail & Foto" onClick={() => openDetail(m)}>
                <Eye className="h-3.5 w-3.5" />
              </Button>
              {!m.isArchived && hasPermission('maintenance.update') && (
                <>
                  <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(m)}>
                    <Pencil className="h-3.5 w-3.5 text-tam-bronze" />
                  </Button>
                  {m.status !== 'COMPLETE' && (
                    <Button variant="outline" size="sm" onClick={() => openComplete(m)}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Selesaikan
                    </Button>
                  )}
                </>
              )}
              {!m.isArchived && m.status === 'COMPLETE' && hasPermission('maintenance.archive') && (
                <Button variant="gold" size="sm" onClick={() => handleArchive(m)}>
                  <Archive className="h-3.5 w-3.5" /> Arsipkan
                </Button>
              )}
            </div>
          );
        },
      },
    ];
    return cols;
  }, [tab, hasPermission]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Report Maintenance CCTV</h2>
          <p className="text-xs text-tam-muted">
            Khusus menampilkan armada dengan kendala/kerusakan CCTV yang belum diarsipkan (tidak menampilkan CCTV normal).
          </p>
        </div>
        {hasPermission('maintenance.create') && tab !== 'ARSIP' && (
          <Button variant="gold" size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Lapor Kerusakan CCTV
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-tam-sand">
        {([
          { id: 'AKDP', label: 'Maintenance CCTV AKDP' },
          { id: 'AKAP', label: 'Maintenance CCTV AKAP' },
          { id: 'ARSIP', label: 'Riwayat Maintenance (Arsip)' },
        ] as { id: MaintTab; label: string }[]).map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setTab(t.id);
              setPage(1);
              setSearchParams({ tab: t.id });
            }}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
              tab === t.id
                ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg'
                : 'border-transparent text-tam-muted hover:text-tam-brown-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card className="p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadData())}
              placeholder="Cari plat nomor, jenis masalah, teknisi..."
              className="tam-input pl-9"
            />
          </div>
          <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }} className="tam-input md:w-52">
            <option value="">Semua Status</option>
            {STATUS_MAINTENANCE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <Button variant="primary" size="sm" onClick={() => { setPage(1); loadData(); }}>Filter</Button>
        </div>

        <DataTable
          data={rows}
          columns={columns}
          loading={loading}
          emptyIcon={<Wrench className="h-6 w-6" />}
          emptyTitle={tab === 'ARSIP' ? 'Belum ada riwayat arsip maintenance' : `Semua CCTV armada ${tab} normal`}
          emptyDescription={tab === 'ARSIP' ? 'Laporan Complete yang diarsipkan akan tampil di sini.' : 'Tidak ada antrean kerusakan CCTV aktif saat ini.'}
        />
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
      </Card>

      {/* Form Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Maintenance ${editing.nomorLaporan}` : 'Laporkan Kendala CCTV Armada'}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleSubmit} loading={saving}>Simpan Laporan</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="tam-label">Armada *</label>
            <select required disabled={!!editing} value={form.armadaId} onChange={(e) => setForm({ ...form, armadaId: e.target.value })} className="tam-input">
              <option value="">-- Pilih Armada --</option>
              {selectableArmadas.map((a) => (
                <option key={a.id} value={a.id}>{a.platNomor} — {a.namaArmada}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="tam-label">Jenis Masalah *</label>
            <select value={form.jenisMasalah} onChange={(e) => setForm({ ...form, jenisMasalah: e.target.value })} className="tam-input">
              {jenisMasalahList.map((j) => (
                <option key={j} value={j}>{j}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="tam-label">Tanggal Laporan *</label>
            <input required type="date" value={form.tanggalLaporan} onChange={(e) => setForm({ ...form, tanggalLaporan: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Teknisi / PIC *</label>
            <input required value={form.teknisiPic} onChange={(e) => setForm({ ...form, teknisiPic: e.target.value })} className="tam-input" placeholder="Nama teknisi atau vendor" />
          </div>
          <div>
            <label className="tam-label">Tanggal Visit</label>
            <input type="date" value={form.tanggalVisit} onChange={(e) => setForm({ ...form, tanggalVisit: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Status Maintenance</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StatusMaintenance })} className="tam-input">
              {STATUS_MAINTENANCE_OPTIONS.filter((s) => editing || s.value !== 'COMPLETE').map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Keterangan Kendala *</label>
            <textarea required rows={3} value={form.keterangan} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} className="tam-input" />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Catatan Teknisi</label>
            <textarea rows={2} value={form.catatanTeknisi} onChange={(e) => setForm({ ...form, catatanTeknisi: e.target.value })} className="tam-input" />
          </div>
        </form>
      </Modal>

      {/* Complete Verification Modal */}
      <Modal
        open={!!completeTarget}
        onClose={() => setCompleteTarget(null)}
        title="Konfirmasi Penyelesaian Maintenance"
        subtitle={completeTarget ? `${completeTarget.nomorLaporan} — ${completeTarget.armada.platNomor}` : ''}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setCompleteTarget(null)}>Batal</Button>
            <Button variant="success" onClick={handleCompleteSubmit}>Verifikasi Complete</Button>
          </>
        }
      >
        <form onSubmit={handleCompleteSubmit} className="space-y-3.5 text-xs">
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 font-bold text-amber-900">
            "Apakah CCTV sudah diperiksa dan dipastikan normal?"
          </div>
          <div>
            <label className="tam-label">Nama Verifikator *</label>
            <input required value={completeForm.verifikatorNama} onChange={(e) => setCompleteForm({ ...completeForm, verifikatorNama: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Tanggal Penyelesaian</label>
            <input type="date" value={completeForm.tanggalSelesai} onChange={(e) => setCompleteForm({ ...completeForm, tanggalSelesai: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Catatan Hasil Pemeriksaan *</label>
            <textarea required rows={3} value={completeForm.catatanVerifikasi} onChange={(e) => setCompleteForm({ ...completeForm, catatanVerifikasi: e.target.value })} className="tam-input" />
          </div>
          <label className="flex items-center gap-2 font-semibold text-tam-brown-900 cursor-pointer pt-1">
            <input type="checkbox" checked={completeForm.confirmedNormal} onChange={(e) => setCompleteForm({ ...completeForm, confirmedNormal: e.target.checked })} />
            Ya, saya memastikan CCTV sudah diperiksa dan kembali normal.
          </label>
        </form>
      </Modal>

      {/* Detail & Photos Modal */}
      <Modal
        open={!!detailData}
        onClose={() => setDetailData(null)}
        title={`Detail ${detailData?.nomorLaporan || ''}`}
        subtitle={detailData ? `${detailData.armada.platNomor} — ${detailData.jenisMasalah}` : ''}
        size="lg"
      >
        {detailData && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-tam-canvas p-3.5 rounded-xl border border-tam-sand">
              <div><span className="text-tam-muted block">Status</span><StatusBadge status={detailData.status} /></div>
              <div><span className="text-tam-muted block">Teknisi / PIC</span><strong>{detailData.teknisiPic}</strong></div>
              <div><span className="text-tam-muted block">Tgl Visit</span><strong>{formatDate(detailData.tanggalVisit)}</strong></div>
              <div className="col-span-2 sm:col-span-3"><span className="text-tam-muted block">Keterangan</span><p className="mt-0.5 text-stone-800">{detailData.keterangan}</p></div>
              {detailData.verifikatorNama && (
                <div className="col-span-2 sm:col-span-3 border-t border-tam-sand pt-2">
                  <span className="text-emerald-700 font-bold">Diverifikasi Normal oleh {detailData.verifikatorNama} ({formatDate(detailData.tanggalSelesai)})</span>
                  <p className="text-stone-600 mt-0.5">{detailData.catatanVerifikasi}</p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['kondisi', 'perbaikan'] as const).map((tipe) => {
                const fileName = tipe === 'kondisi' ? detailData.fotoKondisiName : detailData.fotoPerbaikanName;
                return (
                  <div key={tipe} className="border border-tam-sand rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-tam-brown-900 flex items-center gap-1.5">
                        <Camera className="h-3.5 w-3.5 text-tam-bronze" />
                        Foto {tipe === 'kondisi' ? 'Kondisi Awal' : 'Bukti Perbaikan'}
                      </span>
                      {hasPermission('maintenance.update') && !detailData.isArchived && (
                        <label className="cursor-pointer text-[11px] font-semibold text-tam-bronze hover:underline">
                          Upload
                          <input type="file" accept=".jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => handleUploadPhoto(tipe, e)} />
                        </label>
                      )}
                    </div>
                    {fileName ? (
                      <div className="text-[11px] text-emerald-700 font-medium truncate">✓ {fileName}</div>
                    ) : (
                      <div className="text-[11px] text-tam-muted">Belum ada foto diunggah.</div>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <h4 className="font-bold text-tam-brown-900 mb-2">Riwayat Penanganan Maintenance</h4>
              <div className="divide-y divide-tam-sand/70 border border-tam-sand rounded-xl max-h-48 overflow-y-auto">
                {(detailData.histories || []).map((h) => (
                  <div key={h.id} className="px-3 py-2">
                    <div className="font-semibold text-tam-brown-900">{h.action} {h.statusSesudah ? `→ ${h.statusSesudah}` : ''}</div>
                    <div className="text-stone-600">{h.catatan}</div>
                    <div className="text-[10px] text-tam-muted">{h.createdByNama} • {formatDateTime(h.createdAt)}</div>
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
