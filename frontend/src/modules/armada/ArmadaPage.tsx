import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ColumnDef } from '@tanstack/react-table';
import {
  Bus,
  Plus,
  Search,
  Download,
  Upload,
  Eye,
  Pencil,
  Trash2,
  History,
} from 'lucide-react';
import { api, getApiError, downloadBlob } from '@/services/api';
import { Armada, JenisTrayek, KatalogKelas, PaginatedResponse } from '@/types';
import { Button, Card, Modal, ConfirmDialog, Pagination } from '@/components/ui';
import { DataTable } from '@/components/common/DataTable';
import { SeriBadge, StatusBadge } from '@/components/common/Badges';
import { KatalogKelasPage } from '@/modules/katalog-kelas/KatalogKelasPage';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import { formatDate, formatDateTime } from '@/utils/format';

type ArmadaTab = 'AKDP' | 'AKAP' | 'KATALOG';

export const ArmadaPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const initialTab: ArmadaTab =
    paramTab === 'AKAP' ? 'AKAP' : paramTab === 'KATALOG' ? 'KATALOG' : 'AKDP';

  const [tab, setTab] = useState<ArmadaTab>(initialTab);
  const [rows, setRows] = useState<Armada[]>([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [page, setPage] = useState(1);

  const [katalogKelas, setKatalogKelas] = useState<KatalogKelas[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Armada | null>(null);
  const [saving, setSaving] = useState(false);
  const [detailData, setDetailData] = useState<Armada | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Armada | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    kodeArmada: '',
    platNomor: '',
    namaArmada: '',
    namaSopir: '',
    kapasitasKursi: 30,
    status: 'AKTIF' as 'AKTIF' | 'MAINTENANCE' | 'NONAKTIF',
    katalogKelasId: '',
    keterangan: '',
  });

  const loadMasters = async () => {
    try {
      const kRes = await api.get<{ data: KatalogKelas[] }>('/katalog-kelas', { params: { activeOnly: true } });
      setKatalogKelas(kRes.data.data);
    } catch {
      // ignore
    }
  };

  const loadArmada = async () => {
    if (tab === 'KATALOG') return;
    setLoading(true);
    try {
      const res = await api.get<PaginatedResponse<Armada>>('/armada', {
        params: {
          jenisTrayek: tab,
          page,
          limit: 12,
          search: search.trim() || undefined,
          status: filterStatus || undefined,
        },
      });
      setRows(res.data.data);
      setMeta(res.data.meta);
    } catch (err) {
      toast.error(getApiError(err, 'Gagal memuat data armada.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMasters();
  }, []);

  useEffect(() => {
    if (tab !== 'KATALOG') {
      loadArmada();
    }
  }, [tab, page, filterStatus]);

  const switchTab = (next: ArmadaTab) => {
    setTab(next);
    setPage(1);
    setSearchParams({ tab: next });
  };

  const openCreate = () => {
    setEditing(null);
    setForm({
      kodeArmada: '',
      platNomor: '',
      namaArmada: '',
      namaSopir: '',
      kapasitasKursi: tab === 'AKDP' ? 32 : 30,
      status: 'AKTIF',
      katalogKelasId: tab === 'AKAP' && katalogKelas[0] ? String(katalogKelas[0].id) : '',
      keterangan: '',
    });
    setFormOpen(true);
  };

  const openEdit = (a: Armada) => {
    setEditing(a);
    setForm({
      kodeArmada: a.kodeArmada,
      platNomor: a.platNomor,
      namaArmada: a.namaArmada,
      namaSopir: a.namaSopir ?? '',
      kapasitasKursi: a.kapasitasKursi,
      status: a.status,
      katalogKelasId: a.kelas ? String(a.kelas.id) : '',
      keterangan: a.keterangan ?? '',
    });
    setFormOpen(true);
  };

  const openDetail = async (a: Armada) => {
    try {
      const res = await api.get<{ data: Armada }>(`/armada/${a.id}`);
      setDetailData(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === 'KATALOG') return;
    setSaving(true);
    try {
      const payload = {
        kodeArmada: form.kodeArmada || undefined,
        platNomor: form.platNomor,
        namaArmada: form.namaArmada,
        namaSopir: form.namaSopir.trim() || null,
        jenisTrayek: tab as JenisTrayek,
        kapasitasKursi: Number(form.kapasitasKursi),
        status: form.status,
        katalogKelasId: tab === 'AKAP' && form.katalogKelasId ? Number(form.katalogKelasId) : null,
        keterangan: form.keterangan || null,
      };
      if (editing) {
        await api.put(`/armada/${editing.id}`, payload);
        toast.success('Data armada berhasil diperbarui.');
      } else {
        await api.post('/armada', payload);
        toast.success('Armada baru berhasil ditambahkan.');
      }
      setFormOpen(false);
      loadArmada();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/armada/${deleteTarget.id}`);
      toast.success(`Armada ${deleteTarget.platNomor} dihapus.`);
      setDeleteTarget(null);
      loadArmada();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || tab === 'KATALOG') return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('jenisTrayek', tab);
    try {
      const res = await api.post('/armada/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success(`Import selesai: ${res.data.imported} berhasil, ${res.data.skipped} dilewati.`);
      loadArmada();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const columns = useMemo<ColumnDef<Armada, unknown>[]>(() => {
    const cols: ColumnDef<Armada, unknown>[] = [
      { accessorKey: 'kodeArmada', header: 'ID Armada', cell: ({ row }) => <span className="font-mono text-[11px] font-semibold text-tam-brown-800">{row.original.kodeArmada}</span> },
      { accessorKey: 'platNomor', header: 'Plat Nomor', cell: ({ row }) => <span className="font-bold text-tam-brown-900 whitespace-nowrap">{row.original.platNomor}</span> },
      { accessorKey: 'namaArmada', header: 'Nama Armada' },
      { accessorKey: 'namaSopir', header: 'Supir Batangan', cell: ({ row }) => row.original.namaSopir ? <span className="font-semibold text-tam-brown-900">{row.original.namaSopir}</span> : <span className="text-stone-400">-</span> },
    ];
    // Katalog Seri HANYA ditampilkan pada tab AKAP
    if (tab === 'AKAP') {
      cols.push({
        id: 'seri',
        header: 'Seri / Kelas',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <SeriBadge kodeSeri={row.original.kelas?.kodeSeri} warna={row.original.kelas?.warnaBadge} />
            <span className="text-[10px] text-tam-muted">{row.original.kelas?.kategoriKelas}</span>
          </div>
        ),
      });
    }
    cols.push(
      { accessorKey: 'kapasitasKursi', header: 'Kursi', cell: ({ row }) => `${row.original.kapasitasKursi} seat` },
      { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { accessorKey: 'tanggalInput', header: 'Tgl Input', cell: ({ row }) => formatDate(row.original.tanggalInput) },
      {
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" title="Detail" onClick={() => openDetail(row.original)}>
              <Eye className="h-3.5 w-3.5" />
            </Button>
            {hasPermission('armada.update') && (
              <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(row.original)}>
                <Pencil className="h-3.5 w-3.5 text-tam-bronze" />
              </Button>
            )}
            {hasPermission('armada.delete') && (
              <Button variant="ghost" size="icon" title="Hapus" onClick={() => setDeleteTarget(row.original)}>
                <Trash2 className="h-3.5 w-3.5 text-red-600" />
              </Button>
            )}
          </div>
        ),
      }
    );
    return cols;
  }, [tab, hasPermission]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Master Data Armada PO TAM</h2>
          <p className="text-xs text-tam-muted">
            Data armada terintegrasi otomatis ke Report Penumpang, Maintenance CCTV, Pelanggaran, Bukti CCTV & Okupansi.
          </p>
        </div>
        {tab !== 'KATALOG' && (
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission('armada.import_export') && (
              <>
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImport} />
                <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5" />
                  Import Excel
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadBlob('/armada/export', `master-armada-${tab}.xlsx`, { jenisTrayek: tab })}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Excel
                </Button>
              </>
            )}
            {hasPermission('armada.create') && (
              <Button variant="gold" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Armada {tab}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Tabs AKDP / AKAP / Katalog Kelas AKAP */}
      <div className="flex flex-wrap gap-2 border-b border-tam-sand">
        {(['AKDP', 'AKAP'] as JenisTrayek[]).map((t) => (
          <button
            key={t}
            onClick={() => switchTab(t)}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
              tab === t
                ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg'
                : 'border-transparent text-tam-muted hover:text-tam-brown-800'
            }`}
          >
            Armada {t} {t === 'AKAP' ? '(Dengan Seri Kelas)' : '(Non-Seri)'}
          </button>
        ))}
        {hasPermission('katalog_kelas.view') && (
          <button
            onClick={() => switchTab('KATALOG')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
              tab === 'KATALOG'
                ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg'
                : 'border-transparent text-tam-muted hover:text-tam-brown-800'
            }`}
          >
            Katalog Kelas AKAP
          </button>
        )}
      </div>

      {tab === 'KATALOG' ? (
        <KatalogKelasPage embedded onChanged={loadMasters} />
      ) : (
        <Card className="p-4 space-y-4">
          <div className="flex flex-col md:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadArmada())}
                placeholder="Cari plat nomor, nama armada, ID..."
                className="tam-input pl-9"
              />
            </div>
            <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }} className="tam-input md:w-44">
              <option value="">Semua Status</option>
              <option value="AKTIF">Aktif</option>
              <option value="MAINTENANCE">Maintenance</option>
              <option value="NONAKTIF">Nonaktif</option>
            </select>
            <Button variant="primary" size="sm" onClick={() => { setPage(1); loadArmada(); }}>
              Filter
            </Button>
          </div>

          <DataTable
            data={rows}
            columns={columns}
            loading={loading}
            emptyIcon={<Bus className="h-6 w-6" />}
            emptyTitle={`Belum ada armada ${tab}`}
          />
          <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
        </Card>
      )}

      {/* Form Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Armada ${tab}` : `Tambah Armada ${tab} Baru`}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleSubmit} loading={saving}>Simpan Armada</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="tam-label">ID Armada (opsional, otomatis)</label>
            <input value={form.kodeArmada} onChange={(e) => setForm({ ...form, kodeArmada: e.target.value })} placeholder="Otomatis jika dikosongkan" className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Plat Nomor *</label>
            <input required value={form.platNomor} onChange={(e) => setForm({ ...form, platNomor: e.target.value.toUpperCase() })} placeholder={tab === 'AKDP' ? 'BM 7331 JU' : 'B 7956 TGD'} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Nama Armada *</label>
            <input required value={form.namaArmada} onChange={(e) => setForm({ ...form, namaArmada: e.target.value })} placeholder={tab === 'AKDP' ? 'CAM (LAPARTA)' : 'CAM (GUCCI)'} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Nama Supir Batangan</label>
            <input value={form.namaSopir} onChange={(e) => setForm({ ...form, namaSopir: e.target.value })} placeholder="Otomatis mengisi Driver di Report" className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Kapasitas Kursi *</label>
            <input required type="number" min={1} max={100} value={form.kapasitasKursi} onChange={(e) => setForm({ ...form, kapasitasKursi: Number(e.target.value) })} className="tam-input" />
          </div>
          {tab === 'AKAP' && (
            <div>
              <label className="tam-label">Seri / Katalog Kelas AKAP *</label>
              <select
                required
                value={form.katalogKelasId}
                onChange={(e) => {
                  const kl = katalogKelas.find((k) => String(k.id) === e.target.value);
                  setForm({
                    ...form,
                    katalogKelasId: e.target.value,
                    kapasitasKursi: kl ? kl.jumlahSeat : form.kapasitasKursi,
                  });
                }}
                className="tam-input"
              >
                <option value="">-- Pilih Seri Kelas --</option>
                {katalogKelas.map((k) => (
                  <option key={k.id} value={k.id}>{k.kodeSeri} — {k.kategoriKelas} ({k.jumlahSeat} seat, {k.konfigurasiSeat})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="tam-label">Status Armada *</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'AKTIF' | 'MAINTENANCE' | 'NONAKTIF' })} className="tam-input">
              <option value="AKTIF">Aktif</option>
              <option value="MAINTENANCE">Maintenance</option>
              <option value="NONAKTIF">Nonaktif</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Keterangan</label>
            <textarea rows={3} value={form.keterangan} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} className="tam-input" placeholder="Catatan tambahan mengenai unit armada..." />
          </div>
        </form>
      </Modal>

      {/* Detail + History Modal */}
      <Modal open={!!detailData} onClose={() => setDetailData(null)} title={`Detail Armada ${detailData?.platNomor || ''}`} subtitle={detailData?.namaArmada} size="lg">
        {detailData && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-tam-canvas rounded-xl p-4 border border-tam-sand">
              <div><span className="text-tam-muted block">ID Armada</span><strong>{detailData.kodeArmada}</strong></div>
              <div><span className="text-tam-muted block">Supir Batangan</span><strong>{detailData.namaSopir || '-'}</strong></div>
              <div><span className="text-tam-muted block">Jenis Trayek</span><strong>{detailData.jenisTrayek}</strong></div>
              {detailData.jenisTrayek === 'AKAP' && (
                <div><span className="text-tam-muted block mb-0.5">Seri / Kelas</span><SeriBadge kodeSeri={detailData.kelas?.kodeSeri} warna={detailData.kelas?.warnaBadge} /></div>
              )}
              <div><span className="text-tam-muted block">Kapasitas</span><strong>{detailData.kapasitasKursi} kursi</strong></div>
              <div><span className="text-tam-muted block mb-0.5">Status</span><StatusBadge status={detailData.status} /></div>
            </div>
            {detailData._count && (
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg border border-tam-sand p-2.5"><div className="text-lg font-extrabold text-tam-brown-900">{detailData._count.reportPenumpangs}</div><div className="text-[10px] text-tam-muted">Report</div></div>
                <div className="rounded-lg border border-tam-sand p-2.5"><div className="text-lg font-extrabold text-amber-700">{detailData._count.maintenanceCctvs}</div><div className="text-[10px] text-tam-muted">Maintenance</div></div>
                <div className="rounded-lg border border-tam-sand p-2.5"><div className="text-lg font-extrabold text-red-700">{detailData._count.pelanggarans}</div><div className="text-[10px] text-tam-muted">Pelanggaran</div></div>
                <div className="rounded-lg border border-tam-sand p-2.5"><div className="text-lg font-extrabold text-tam-bronze">{detailData._count.buktiCctvs}</div><div className="text-[10px] text-tam-muted">Bukti CCTV</div></div>
              </div>
            )}
            <div>
              <h4 className="text-xs font-bold text-tam-brown-900 flex items-center gap-1.5 mb-2">
                <History className="h-3.5 w-3.5 text-tam-bronze" /> Riwayat Perubahan Data Armada
              </h4>
              <div className="divide-y divide-tam-sand/70 border border-tam-sand rounded-xl max-h-56 overflow-y-auto">
                {(detailData.histories || []).map((h) => (
                  <div key={h.id} className="px-3 py-2 text-xs">
                    <div className="font-semibold text-tam-brown-900">{h.action} — <span className="font-normal text-stone-600">{h.note}</span></div>
                    <div className="text-[10px] text-tam-muted">{h.changedByNama} • {formatDateTime(h.createdAt)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Data Armada"
        description={`Apakah Anda yakin ingin menghapus (soft delete) armada ${deleteTarget?.platNomor} - ${deleteTarget?.namaArmada}? Data arsip historis tetap tersimpan.`}
        confirmLabel="Ya, Hapus"
      />
    </div>
  );
};
