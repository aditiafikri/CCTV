import React, { useEffect, useState } from 'react';
import {
  Video,
  FileText,
  Plus,
  Search,
  Share2,
  Copy,
  Download,
  Trash2,
  Upload,
  Pause,
  ExternalLink,
  ShieldOff,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { api, getApiError, downloadBlob } from '@/services/api';
import { Armada, BuktiCctv, PaginatedResponse, Pelanggaran, PublicShareToken, ReportPenumpang } from '@/types';
import { Button, Card, Modal, Badge, ConfirmDialog, EmptyState, Pagination, Skeleton } from '@/components/ui';
import { SeriBadge, TrayekBadge } from '@/components/common/Badges';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import { useChunkedUpload } from '@/hooks/useChunkedUpload';
import { formatDate, formatDateTime, formatFileSize, toInputDate } from '@/utils/format';

export const BuktiCctvPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const { tasks, uploadFile, pauseTask, clearCompleted } = useChunkedUpload();

  const [items, setItems] = useState<BuktiCctv[]>([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterJenis, setFilterJenis] = useState('');
  const [page, setPage] = useState(1);

  const [armadas, setArmadas] = useState<Armada[]>([]);
  const [reports, setReports] = useState<ReportPenumpang[]>([]);
  const [pelanggarans, setPelanggarans] = useState<Pelanggaran[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadTarget, setUploadTarget] = useState<BuktiCctv | null>(null);
  const [shareTarget, setShareTarget] = useState<BuktiCctv | null>(null);
  const [previewFile, setPreviewFile] = useState<{ name: string; url: string; kategori: 'VIDEO' | 'DOKUMEN_PDF' } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BuktiCctv | null>(null);

  const [selectedVideo, setSelectedVideo] = useState<File | null>(null);
  const [selectedVideoPreview, setSelectedVideoPreview] = useState<string | null>(null);
  const [pdfSubKategori, setPdfSubKategori] = useState('Berita Acara');

  const [shareForm, setShareForm] = useState({
    label: 'Tautan Evaluasi Manajemen',
    expiresAt: '',
    allowDownload: true,
  });
  const [accessLogs, setAccessLogs] = useState<{ id: number; action: string; fileName?: string; ipAddress?: string; accessedAt: string }[]>([]);
  const [activeLogTokenId, setActiveLogTokenId] = useState<number | null>(null);

  const [form, setForm] = useState({
    judul: '',
    armadaId: '',
    tanggalKejadian: toInputDate(),
    jamKejadian: '10:00',
    ruteLabel: '',
    namaSopir: '',
    namaCrew: '',
    catatan: '',
    reportPenumpangIds: [] as number[],
    pelanggaranIds: [] as number[],
  });

  const loadMasters = async () => {
    try {
      const [aRes, rRes, pRes] = await Promise.all([
        api.get<PaginatedResponse<Armada>>('/armada', { params: { all: 'true' } }),
        api.get<PaginatedResponse<ReportPenumpang>>('/report-penumpang', { params: { limit: 50 } }),
        api.get<PaginatedResponse<Pelanggaran>>('/pelanggaran', { params: { limit: 50 } }),
      ]);
      setArmadas(aRes.data.data);
      setReports(rRes.data.data);
      setPelanggarans(pRes.data.data);
    } catch {
      // ignore
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get<PaginatedResponse<BuktiCctv>>('/bukti-cctv', {
        params: {
          page,
          limit: 9,
          jenisTrayek: filterJenis || undefined,
          search: search.trim() || undefined,
        },
      });
      setItems(res.data.data);
      setMeta(res.data.meta);
      if (shareTarget) {
        const refreshed = res.data.data.find((b) => b.id === shareTarget.id);
        if (refreshed) setShareTarget(refreshed);
      }
      if (uploadTarget) {
        const refreshed = res.data.data.find((b) => b.id === uploadTarget.id);
        if (refreshed) setUploadTarget(refreshed);
      }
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
    loadData();
  }, [page, filterJenis]);

  const openCreate = () => {
    const first = armadas[0];
    setForm({
      judul: '',
      armadaId: first ? String(first.id) : '',
      tanggalKejadian: toInputDate(),
      jamKejadian: '10:00',
      ruteLabel: first ? `${first.trayek.kotaAsal} - ${first.trayek.kotaTujuan}` : '',
      namaSopir: '',
      namaCrew: '',
      catatan: '',
      reportPenumpangIds: [],
      pelanggaranIds: [],
    });
    setFormOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post<{ data: BuktiCctv }>('/bukti-cctv', {
        ...form,
        armadaId: Number(form.armadaId),
      });
      toast.success(`Record bukti ${res.data.data.kodeBukti} dibuat. Silakan unggah video/PDF.`);
      setFormOpen(false);
      await loadData();
      setUploadTarget(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleVideoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (selectedVideoPreview) URL.revokeObjectURL(selectedVideoPreview);
    setSelectedVideo(f);
    setSelectedVideoPreview(URL.createObjectURL(f));
  };

  const startVideoUpload = async () => {
    if (!uploadTarget || !selectedVideo) return;
    try {
      const result = await uploadFile(uploadTarget.id, selectedVideo, 'VIDEO', 'Video CCTV');
      if (!result.paused) {
        toast.success(`Video "${selectedVideo.name}" selesai diunggah.`);
        setSelectedVideo(null);
        if (selectedVideoPreview) URL.revokeObjectURL(selectedVideoPreview);
        setSelectedVideoPreview(null);
        loadData();
      }
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTarget) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('subKategori', pdfSubKategori);
    try {
      await api.post(`/bukti-cctv/${uploadTarget.id}/documents`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(`Dokumen PDF "${file.name}" berhasil diunggah.`);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareTarget) return;
    try {
      const res = await api.post<{ data: PublicShareToken }>(`/bukti-cctv/${shareTarget.id}/share`, {
        label: shareForm.label,
        allowDownload: shareForm.allowDownload,
        expiresAt: shareForm.expiresAt || null,
      });
      toast.success('Tautan publik unik berhasil dibuat.');
      navigator.clipboard?.writeText(res.data.data.shareUrl).catch(() => undefined);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleRevoke = async (tokenId: number) => {
    try {
      await api.post(`/bukti-cctv/share/${tokenId}/revoke`);
      toast.success('Akses tautan publik berhasil dicabut.');
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleReactivate = async (tokenId: number) => {
    try {
      await api.post(`/bukti-cctv/share/${tokenId}/reactivate`);
      toast.success('Tautan publik diaktifkan kembali.');
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleToggleDownload = async (t: PublicShareToken) => {
    try {
      await api.patch(`/bukti-cctv/share/${t.id}`, { allowDownload: !t.allowDownload });
      toast.success(`Izin download diubah menjadi ${!t.allowDownload ? 'DIIZINKAN' : 'DILARANG'}.`);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const loadShareLogs = async (tokenId: number) => {
    try {
      const res = await api.get(`/bukti-cctv/share/${tokenId}/logs`);
      setAccessLogs(res.data.data);
      setActiveLogTokenId(tokenId);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/bukti-cctv/${deleteTarget.id}`);
      toast.success('Bukti CCTV berhasil dihapus dan seluruh link publik dinonaktifkan.');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const copyLink = (url: string) => {
    navigator.clipboard?.writeText(url);
    toast.success('Tautan publik disalin ke clipboard.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Bukti CCTV & Public Share</h2>
          <p className="text-xs text-tam-muted">
            Penyimpanan rekaman video besar (MP4/MOV/WebM resumable upload) & PDF dengan tautan publik aman tanpa login.
          </p>
        </div>
        {hasPermission('bukti.upload') && (
          <Button variant="gold" size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Tambah Bukti CCTV
          </Button>
        )}
      </div>

      {/* Upload Progress Banner */}
      {tasks.length > 0 && (
        <Card className="p-3.5 space-y-2 border-tam-gold/50 bg-tam-gold-soft/40">
          <div className="flex items-center justify-between text-xs font-bold text-tam-brown-900">
            <span>Status Upload Video Besar (Resumable Chunked)</span>
            <button onClick={clearCompleted} className="text-[11px] text-tam-bronze hover:underline">Bersihkan selesai</button>
          </div>
          {tasks.map((t) => (
            <div key={t.id} className="bg-white rounded-lg border border-tam-sand p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold truncate">{t.fileName} ({formatFileSize(t.totalSize)})</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-tam-bronze">{t.progress}%</span>
                  {t.status === 'uploading' && (
                    <button onClick={() => pauseTask(t.id)} className="text-amber-700 hover:text-amber-900" title="Jeda">
                      <Pause className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="h-2 w-full rounded-full bg-tam-sand/70 overflow-hidden">
                <div
                  className={`h-full transition-all ${t.status === 'error' ? 'bg-red-500' : t.status === 'completed' ? 'bg-emerald-600' : 'bg-tam-gold'}`}
                  style={{ width: `${t.progress}%` }}
                />
              </div>
              {t.error && <div className="text-[10px] text-red-600">{t.error}</div>}
            </div>
          ))}
        </Card>
      )}

      {/* Filter Bar */}
      <Card className="p-3.5 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadData())}
            placeholder="Cari ID bukti, judul, plat nomor, sopir..."
            className="tam-input pl-9"
          />
        </div>
        <select value={filterJenis} onChange={(e) => { setFilterJenis(e.target.value); setPage(1); }} className="tam-input sm:w-44">
          <option value="">Semua Trayek</option>
          <option value="AKDP">AKDP</option>
          <option value="AKAP">AKAP</option>
        </select>
        <Button variant="primary" size="sm" onClick={() => { setPage(1); loadData(); }}>Cari</Button>
      </Card>

      {/* Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-60" />)}
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<Video className="h-6 w-6" />} title="Belum ada Bukti CCTV tersimpan" />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((b) => {
              const activeShare = b.shareTokens.find((s) => s.isActive && !s.isRevoked);
              return (
                <Card key={b.id} className="p-4 flex flex-col justify-between gap-3 hover:shadow-elevated transition">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-tam-brown-900">{b.kodeBukti}</span>
                        <TrayekBadge jenis={b.jenisTrayek} />
                        {b.jenisTrayek === 'AKAP' && <SeriBadge kodeSeri={b.katalogKelas?.kodeSeri} warna={b.katalogKelas?.warnaBadge} />}
                      </div>
                      {activeShare ? (
                        <Badge variant="success">Share Aktif</Badge>
                      ) : (
                        <Badge variant="neutral">Belum Dibagikan</Badge>
                      )}
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-tam-brown-900 leading-snug line-clamp-2">{b.judul}</h3>
                      <div className="text-[11px] text-tam-muted mt-1">
                        <strong>{b.armada.platNomor}</strong> • {b.ruteLabel} • {formatDate(b.tanggalKejadian)} {b.jamKejadian}
                      </div>
                      <div className="text-[11px] text-stone-600">Sopir: {b.namaSopir}</div>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {b.files.length === 0 ? (
                        <p className="text-[11px] text-amber-700 bg-amber-50 rounded-lg px-2.5 py-1.5 border border-amber-200">
                          Belum ada file video/PDF. Klik Kelola File untuk upload.
                        </p>
                      ) : (
                        b.files.map((f) => (
                          <div key={f.id} className="flex items-center justify-between gap-2 rounded-lg bg-tam-canvas border border-tam-sand px-2.5 py-1.5 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {f.kategori === 'VIDEO' ? (
                                <Video className="h-3.5 w-3.5 text-tam-bronze shrink-0" />
                              ) : (
                                <FileText className="h-3.5 w-3.5 text-red-600 shrink-0" />
                              )}
                              <span className="truncate font-medium">{f.originalName}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() =>
                                  setPreviewFile({
                                    name: f.originalName,
                                    url: `/api/bukti-cctv/files/${f.id}/stream`,
                                    kategori: f.kategori,
                                  })
                                }
                                className="p-1 text-tam-brown-800 hover:text-tam-gold-dark"
                                title="Preview"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => downloadBlob(`/bukti-cctv/files/${f.id}/download`, f.originalName)}
                                className="p-1 text-tam-bronze hover:text-tam-brown-900"
                                title="Download"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-tam-sand">
                    <div className="flex items-center gap-1.5">
                      {hasPermission('bukti.upload') && (
                        <Button variant="outline" size="sm" onClick={() => setUploadTarget(b)}>
                          <Upload className="h-3.5 w-3.5" /> Upload
                        </Button>
                      )}
                      {hasPermission('bukti.share') && (
                        <Button variant="secondary" size="sm" onClick={() => setShareTarget(b)}>
                          <Share2 className="h-3.5 w-3.5" /> Share
                        </Button>
                      )}
                    </div>
                    {hasPermission('bukti.delete') && (
                      <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(b)} title="Hapus Bukti">
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
          <Card className="px-4 py-2">
            <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
          </Card>
        </>
      )}

      {/* Create Bukti Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Tambah Record Bukti CCTV"
        subtitle="Isi metadata kejadian lalu lanjutkan unggah file video (MP4/MOV/WebM) dan dokumen PDF."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleCreate} loading={saving}>Buat & Lanjut Upload</Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="tam-label">Judul Bukti *</label>
            <input required value={form.judul} onChange={(e) => setForm({ ...form, judul: e.target.value })} placeholder="Contoh: Rekaman CCTV Selisih Penumpang PKU - Dumai" className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Armada *</label>
            <select
              required
              value={form.armadaId}
              onChange={(e) => {
                const arm = armadas.find((a) => String(a.id) === e.target.value);
                setForm({
                  ...form,
                  armadaId: e.target.value,
                  ruteLabel: arm ? `${arm.trayek.kotaAsal} - ${arm.trayek.kotaTujuan}` : form.ruteLabel,
                });
              }}
              className="tam-input"
            >
              <option value="">-- Pilih Armada --</option>
              {armadas.map((a) => (
                <option key={a.id} value={a.id}>{a.platNomor} — {a.namaArmada} ({a.jenisTrayek})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="tam-label">Rute</label>
            <input value={form.ruteLabel} onChange={(e) => setForm({ ...form, ruteLabel: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Tanggal Kejadian *</label>
            <input required type="date" value={form.tanggalKejadian} onChange={(e) => setForm({ ...form, tanggalKejadian: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Jam Kejadian *</label>
            <input required type="time" value={form.jamKejadian} onChange={(e) => setForm({ ...form, jamKejadian: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Nama Sopir *</label>
            <input required value={form.namaSopir} onChange={(e) => setForm({ ...form, namaSopir: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Nama Crew</label>
            <input value={form.namaCrew} onChange={(e) => setForm({ ...form, namaCrew: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Hubungkan ke Report Penumpang</label>
            <select
              multiple
              value={form.reportPenumpangIds.map(String)}
              onChange={(e) => setForm({ ...form, reportPenumpangIds: Array.from(e.target.selectedOptions).map((o) => Number(o.value)) })}
              className="tam-input h-24 text-xs"
            >
              {reports.map((r) => (
                <option key={r.id} value={r.id}>{r.nomorReport} — {r.armada?.platNomor || r.backupArmadaLabel || 'BACKUP'}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="tam-label">Hubungkan ke Rekap Pelanggaran</label>
            <select
              multiple
              value={form.pelanggaranIds.map(String)}
              onChange={(e) => setForm({ ...form, pelanggaranIds: Array.from(e.target.selectedOptions).map((o) => Number(o.value)) })}
              className="tam-input h-24 text-xs"
            >
              {pelanggarans.map((p) => (
                <option key={p.id} value={p.id}>{p.nomorLaporan} — {p.armada.platNomor}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Catatan Singkat (ditampilkan pada link publik)</label>
            <textarea rows={2} value={form.catatan} onChange={(e) => setForm({ ...form, catatan: e.target.value })} className="tam-input" />
          </div>
        </form>
      </Modal>

      {/* Upload Video & PDF Modal */}
      <Modal
        open={!!uploadTarget}
        onClose={() => { setUploadTarget(null); setSelectedVideo(null); if (selectedVideoPreview) URL.revokeObjectURL(selectedVideoPreview); setSelectedVideoPreview(null); }}
        title={`Upload File — ${uploadTarget?.kodeBukti || ''}`}
        subtitle={uploadTarget?.judul}
        size="lg"
      >
        {uploadTarget && (
          <div className="space-y-5 text-xs">
            {/* A. Video */}
            <div className="rounded-xl border border-tam-sand p-4 space-y-3 bg-tam-canvas/50">
              <div className="font-bold text-tam-brown-900 flex items-center gap-2">
                <Video className="h-4 w-4 text-tam-bronze" /> A. Upload Bukti Video (MP4, MOV, WebM — Chunked Resumable)
              </div>
              <input type="file" accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" onChange={handleVideoPick} className="text-xs w-full" />
              {selectedVideoPreview && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-tam-muted">Preview Video sebelum diunggah:</div>
                  <video src={selectedVideoPreview} controls className="w-full max-h-56 rounded-xl bg-black" />
                  <Button variant="gold" size="sm" onClick={startVideoUpload}>
                    <Upload className="h-3.5 w-3.5" /> Mulai Upload Video ({formatFileSize(selectedVideo?.size)})
                  </Button>
                </div>
              )}
            </div>

            {/* B. PDF */}
            <div className="rounded-xl border border-tam-sand p-4 space-y-3">
              <div className="font-bold text-tam-brown-900 flex items-center gap-2">
                <FileText className="h-4 w-4 text-red-600" /> B. Upload Dokumen Pendukung (PDF)
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select value={pdfSubKategori} onChange={(e) => setPdfSubKategori(e.target.value)} className="tam-input sm:w-52">
                  <option value="Berita Acara">Berita Acara</option>
                  <option value="Manifest">Manifest</option>
                  <option value="Surat Jalan">Surat Jalan</option>
                  <option value="Dokumen Investigasi">Dokumen Investigasi</option>
                  <option value="Dokumen Pendukung">Lainnya</option>
                </select>
                <label className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-lg border border-tam-bronze bg-tam-gold-soft px-4 py-2 font-semibold text-tam-brown-900 hover:bg-amber-100">
                  <Upload className="h-3.5 w-3.5" /> Pilih File PDF
                  <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={handlePdfUpload} />
                </label>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Public Share Manager Modal */}
      <Modal
        open={!!shareTarget}
        onClose={() => { setShareTarget(null); setActiveLogTokenId(null); }}
        title={`Public Share Manager — ${shareTarget?.kodeBukti || ''}`}
        subtitle="Penerima tautan dapat membuka video & PDF bukti tanpa login. Tidak ada data internal lain yang diekspos."
        size="lg"
      >
        {shareTarget && (
          <div className="space-y-4 text-xs">
            <form onSubmit={handleCreateShare} className="rounded-xl bg-tam-canvas border border-tam-sand p-3.5 space-y-3">
              <div className="font-bold text-tam-brown-900">Buat Tautan Publik Baru</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input value={shareForm.label} onChange={(e) => setShareForm({ ...shareForm, label: e.target.value })} placeholder="Label tautan" className="tam-input" />
                <input type="date" value={shareForm.expiresAt} onChange={(e) => setShareForm({ ...shareForm, expiresAt: e.target.value })} className="tam-input" title="Masa berlaku (kosong = tanpa batas)" />
              </div>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="flex items-center gap-2 font-medium text-tam-brown-900">
                  <input type="checkbox" checked={shareForm.allowDownload} onChange={(e) => setShareForm({ ...shareForm, allowDownload: e.target.checked })} />
                  Izinkan penerima mengunduh PDF / Video
                </label>
                <Button type="submit" variant="gold" size="sm">
                  <Share2 className="h-3.5 w-3.5" /> Generate Link Publik
                </Button>
              </div>
            </form>

            <div className="space-y-2.5">
              {shareTarget.shareTokens.length === 0 ? (
                <p className="text-center text-tam-muted py-4">Belum ada tautan publik dibuat.</p>
              ) : (
                shareTarget.shareTokens.map((t) => (
                  <div key={t.id} className="rounded-xl border border-tam-sand p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <span className="font-bold text-tam-brown-900">{t.label || 'Tautan Publik'}</span>
                        <span className="ml-2">{t.isRevoked ? <Badge variant="danger">Dicabut (Revoked)</Badge> : <Badge variant="success">Aktif</Badge>}</span>
                      </div>
                      <span className="text-[11px] text-tam-muted">Diakses {t.accessCount}x • Exp: {t.expiresAt ? formatDate(t.expiresAt) : 'Tanpa Batas'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-tam-canvas rounded-lg px-2.5 py-1.5 font-mono text-[11px]">
                      <span className="truncate flex-1">{t.shareUrl}</span>
                      <button onClick={() => copyLink(t.shareUrl)} className="text-tam-bronze hover:text-tam-brown-900" title="Salin"><Copy className="h-3.5 w-3.5" /></button>
                      <a href={t.shareUrl} target="_blank" rel="noreferrer" className="text-tam-brown-900 hover:text-tam-gold-dark" title="Buka halaman publik"><ExternalLink className="h-3.5 w-3.5" /></a>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button variant="outline" size="sm" onClick={() => handleToggleDownload(t)}>
                        Download: {t.allowDownload ? 'Diizinkan' : 'Dilarang'}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => loadShareLogs(t.id)}>
                        Log Akses ({t._count?.accessLogs ?? t.accessCount})
                      </Button>
                      {t.isRevoked ? (
                        <Button variant="success" size="sm" onClick={() => handleReactivate(t.id)}>
                          <RefreshCw className="h-3 w-3" /> Aktifkan Kembali
                        </Button>
                      ) : (
                        <Button variant="danger" size="sm" onClick={() => handleRevoke(t.id)}>
                          <ShieldOff className="h-3 w-3" /> Revoke Akses
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {activeLogTokenId && (
              <div className="border-t border-tam-sand pt-3 space-y-2">
                <h4 className="font-bold text-tam-brown-900">Log Waktu Akses Tautan</h4>
                <div className="max-h-40 overflow-y-auto divide-y divide-tam-sand/70 border border-tam-sand rounded-lg">
                  {accessLogs.length === 0 ? (
                    <p className="p-3 text-center text-tam-muted">Belum ada catatan akses.</p>
                  ) : (
                    accessLogs.map((l) => (
                      <div key={l.id} className="px-3 py-1.5 flex justify-between gap-2 text-[11px]">
                        <span><strong>{l.action}</strong> {l.fileName ? `— ${l.fileName}` : ''}</span>
                        <span className="text-tam-muted">{l.ipAddress || '-'} • {formatDateTime(l.accessedAt)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Preview File Modal */}
      <Modal open={!!previewFile} onClose={() => setPreviewFile(null)} title={previewFile?.name || 'Preview File'} size="xl">
        {previewFile?.kategori === 'VIDEO' ? (
          <video src={previewFile.url} controls autoPlay className="w-full max-h-[65vh] rounded-xl bg-black" />
        ) : (
          <iframe src={previewFile?.url} className="w-full h-[68vh] rounded-xl border border-tam-sand" title={previewFile?.name} />
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Bukti CCTV"
        description={`Yakin ingin menghapus bukti ${deleteTarget?.kodeBukti}? Seluruh tautan publik terkait akan langsung dinonaktifkan.`}
        confirmLabel="Ya, Hapus"
      />
    </div>
  );
};
