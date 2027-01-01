import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Download,
  Eye,
  FileText,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, downloadBlob, getApiError } from '@/services/api';
import { ReportPenumpangAttachment } from '@/types';
import { Button, Modal } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateTime } from '@/utils/format';

export type ReportDocMode = 'SJ' | 'BUKTI_CEK';

interface Props {
  open: boolean;
  onClose: () => void;
  mode: ReportDocMode;
  subtitle: string;
  reportId?: number | null;
  hasArmada: boolean;
  files: ReportPenumpangAttachment[];
  canEdit: boolean;
  onEnsureSavedReportId: () => Promise<number | null>;
  onUploaded: (reportId: number, file: ReportPenumpangAttachment) => void;
  onDeleted: (detailId: number) => void;
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Kompres foto besar di browser agar cepat diunggah dan hemat kuota D1/R2.
 * File PDF langsung diunggah apa adanya.
 */
async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 700 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'sj-foto';
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export const ReportDocModal: React.FC<Props> = ({
  open,
  onClose,
  mode,
  subtitle,
  reportId,
  hasArmada,
  files,
  canEdit,
  onEnsureSavedReportId,
  onUploaded,
  onDeleted,
}) => {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const isBuktiCek = mode === 'BUKTI_CEK';
  const defaultTitle = isBuktiCek ? 'Bukti Pengecekan' : 'Surat Jalan (SJ)';
  const docLabel = isBuktiCek ? 'PDF bukti pengecekan' : 'dokumen SJ';

  const [uploadTitle, setUploadTitle] = useState(defaultTitle);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [preview, setPreview] = useState<{
    id: number;
    url: string;
    mimeType: string;
    fileName: string;
    judul: string;
  } | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const clearPreview = useCallback(() => {
    setPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    if (open) {
      setUploadTitle(defaultTitle);
      clearPreview();
      setDragOver(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } else {
      clearPreview();
    }
  }, [open, defaultTitle, clearPreview]);

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const handleClose = () => {
    clearPreview();
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClose();
  };

  const uploadFile = useCallback(
    async (rawFile: File) => {
      if (uploading) return;

      const mime = (rawFile.type || '').toLowerCase();
      const lowerName = (rawFile.name || '').toLowerCase();

      if (isBuktiCek) {
        const isPdf = mime === 'application/pdf' || /\.pdf$/.test(lowerName);
        if (!isPdf) {
          toastRef.current.warning('Bukti pengecekan hanya mendukung format file PDF.');
          if (fileInputRef.current) fileInputRef.current.value = '';
          return;
        }
      } else {
        const allowedMime =
          ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(mime) ||
          /\.(pdf|jpe?g|png|webp)$/.test(lowerName);
        if (!allowedMime) {
          toastRef.current.warning('Format file tidak didukung. Gunakan foto (JPG/PNG/WebP) atau dokumen PDF.');
          if (fileInputRef.current) fileInputRef.current.value = '';
          return;
        }
      }

      if (!hasArmada) {
        toastRef.current.warning(
          `Pilih Plat Nomor armada terlebih dahulu sebelum mengunggah ${docLabel}.`
        );
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      let namedFile = rawFile;
      if (!isBuktiCek && (!rawFile.name || /^image\.(png|jpe?g|webp)$/i.test(rawFile.name))) {
        const ext =
          mime === 'application/pdf'
            ? 'pdf'
            : mime === 'image/jpeg'
            ? 'jpg'
            : mime === 'image/webp'
            ? 'webp'
            : 'png';
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
          now.getDate()
        ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
        namedFile = new File([rawFile], `SJ-WA-${stamp}.${ext}`, {
          type: rawFile.type || (ext === 'pdf' ? 'application/pdf' : `image/${ext === 'jpg' ? 'jpeg' : ext}`),
        });
      }

      setUploading(true);
      try {
        const ensuredReportId = reportId ?? (await onEnsureSavedReportId());
        if (!ensuredReportId) return;

        const fileToUpload = isBuktiCek ? namedFile : await compressImageIfNeeded(namedFile);
        const formData = new FormData();
        formData.append('file', fileToUpload);
        formData.append('judul', uploadTitle.trim() || defaultTitle);
        if (isBuktiCek) {
          formData.append('tipe', 'BUKTI_CEK');
        }

        const res = await api.post<{ data: ReportPenumpangAttachment }>(
          `/report-penumpang/${ensuredReportId}/attachments`,
          formData
        );
        const uploaded = res.data.data;
        onUploaded(ensuredReportId, uploaded);
        toastRef.current.success(
          `${isBuktiCek ? 'PDF bukti pengecekan' : 'Dokumen SJ'} "${uploaded.fileName || namedFile.name}" berhasil diunggah.`
        );
      } catch (err) {
        toastRef.current.error(getApiError(err, `Gagal mengunggah ${docLabel}.`));
      } finally {
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [
      uploading,
      isBuktiCek,
      hasArmada,
      docLabel,
      reportId,
      onEnsureSavedReportId,
      uploadTitle,
      defaultTitle,
      onUploaded,
    ]
  );

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    await uploadFile(rawFile);
  };

  const handlePasteFromClipboardButton = async () => {
    if (isBuktiCek) return;
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      toast.info('Browser tidak mendukung baca clipboard langsung. Cukup tekan Ctrl+V di dalam jendela ini.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => ['image/png', 'image/jpeg', 'image/webp'].includes(t));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType === 'image/jpeg' ? 'jpg' : imgType === 'image/webp' ? 'webp' : 'png';
          const file = new File([blob], `image.${ext}`, { type: imgType });
          await uploadFile(file);
          return;
        }
      }
      toast.warning(
        'Tidak ada gambar di clipboard. Salin gambar dari WhatsApp (klik kanan → Salin Gambar), lalu tempel lagi.'
      );
    } catch {
      toast.info(
        'Izin clipboard belum aktif. Langsung tekan Ctrl+V di dalam jendela ini untuk menempel gambar dari WhatsApp.'
      );
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (!canEdit || uploading) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      await uploadFile(dropped);
    }
  };

  // Global Ctrl+V Paste listener saat Modal Dokumen SJ terbuka
  useEffect(() => {
    if (!open || isBuktiCek || !canEdit) return;
    const onPaste = (e: ClipboardEvent) => {
      if (uploading) return;
      const items = Array.from(e.clipboardData?.items || []);
      const fileItem = items.find(
        (it) =>
          it.kind === 'file' &&
          (['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(it.type) ||
            it.type.startsWith('image/'))
      );
      const file = fileItem?.getAsFile() || e.clipboardData?.files?.[0];
      if (!file) return;
      e.preventDefault();
      uploadFile(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, isBuktiCek, canEdit, uploading, uploadFile]);

  const handlePreview = async (att: ReportPenumpangAttachment) => {
    setPreviewLoadingId(att.id);
    try {
      const res = await api.get(`/report-penumpang/attachments/${att.id}/download`, {
        params: { inline: 1 },
        responseType: 'blob',
      });
      clearPreview();
      const mimeType = att.mimeType || res.data.type || 'application/octet-stream';
      const blobUrl = URL.createObjectURL(res.data);
      setPreview({
        id: att.id,
        url: blobUrl,
        mimeType,
        fileName: att.fileName || att.judul,
        judul: att.judul,
      });
    } catch (err) {
      toast.error(getApiError(err, `Gagal memuat pratinjau ${docLabel}.`));
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleDownload = async (att: ReportPenumpangAttachment) => {
    try {
      const fallback = isBuktiCek ? `bukti-cek-${att.id}.pdf` : `surat-jalan-${att.id}`;
      await downloadBlob(`/report-penumpang/attachments/${att.id}/download`, att.fileName || fallback);
    } catch (err) {
      toast.error(getApiError(err, `Gagal mengunduh ${docLabel}.`));
    }
  };

  const handleDelete = async (att: ReportPenumpangAttachment) => {
    if (!window.confirm(`Hapus ${docLabel} "${att.fileName || att.judul}"?`)) return;
    setDeletingId(att.id);
    try {
      await api.delete(`/report-penumpang/attachments/${att.id}`);
      if (preview?.id === att.id) clearPreview();
      onDeleted(att.id);
      toast.success(`${isBuktiCek ? 'PDF bukti pengecekan' : 'Dokumen SJ'} berhasil dihapus.`);
    } catch (err) {
      toast.error(getApiError(err, `Gagal menghapus ${docLabel}.`));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={isBuktiCek ? 'Bukti Pengecekan Armada (PDF)' : 'Dokumen File Surat Jalan (SJ)'}
      subtitle={subtitle}
      size="xl"
      footer={
        <Button variant="outline" size="sm" onClick={handleClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-4 text-xs">
        {canEdit && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!dragOver) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-3.5 space-y-2.5 transition ${
              dragOver
                ? isBuktiCek
                  ? 'border-rose-500 bg-rose-50/80 ring-2 ring-rose-400/30'
                  : 'border-tam-gold bg-tam-gold-soft/75 ring-2 ring-tam-gold/30'
                : isBuktiCek
                ? 'border-rose-300 bg-rose-50/35'
                : 'border-tam-gold/50 bg-tam-gold-soft/30'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="flex-1">
                <label className="tam-label">Judul Dokumen</label>
                <input
                  className="tam-input bg-white"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder={defaultTitle}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isBuktiCek && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={uploading}
                    onClick={handlePasteFromClipboardButton}
                    title="Salin gambar dari WhatsApp Web/Desktop lalu klik tombol ini atau tekan Ctrl+V"
                    className="border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5 text-emerald-700" />
                    Tempel dari WA (Ctrl+V)
                  </Button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={isBuktiCek ? '.pdf,application/pdf' : '.pdf,image/jpeg,image/png,image/webp'}
                  onChange={handleFileInputChange}
                  className="hidden"
                />
                <Button
                  variant="gold"
                  size="sm"
                  loading={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? 'Mengunggah...' : isBuktiCek ? 'Pilih File PDF' : 'Pilih File'}
                </Button>
              </div>
            </div>
            <p className="text-[10.5px] text-stone-600 leading-relaxed">
              {isBuktiCek ? (
                <>
                  Unggah atau tarik &amp; lepas file <strong>PDF bukti pengecekan armada</strong> (hasil cek CCTV, manifest, berita acara, dll.) ke area ini. Khusus format <strong>.pdf</strong>.
                </>
              ) : (
                <>
                  <strong>Langsung dari WhatsApp:</strong> klik kanan foto SJ → <em>Salin Gambar</em> → tekan{' '}
                  <kbd className="rounded bg-white border border-stone-300 px-1 py-0.5 font-mono text-[9.5px] font-bold">
                    Ctrl+V
                  </kbd>{' '}
                  di jendela ini (atau tarik &amp; lepas file <strong>PDF / Foto</strong> ke area ini). Foto besar otomatis diperkecil.
                </>
              )}
              {!reportId && (
                <span className="block text-amber-800 font-semibold mt-0.5">
                  Catatan: baris ini akan disimpan otomatis ke server saat Anda mengunggah {docLabel}.
                </span>
              )}
            </p>
          </div>
        )}

        {/* Daftar File Terunggah */}
        <div className="space-y-2">
          <div className="font-bold text-tam-brown-900">
            {isBuktiCek ? 'File PDF Bukti Pengecekan' : 'File SJ Terunggah'} ({files.length})
          </div>
          {files.length === 0 ? (
            <div className="rounded-xl border border-dashed border-tam-sand bg-tam-canvas/50 py-6 text-center text-tam-muted">
              {isBuktiCek
                ? 'Belum ada file PDF bukti pengecekan untuk armada ini.'
                : 'Belum ada file Surat Jalan untuk keberangkatan ini.'}
            </div>
          ) : (
            <div className="divide-y divide-tam-sand border border-tam-sand rounded-xl overflow-hidden bg-white">
              {files.map((att) => (
                <div
                  key={att.id}
                  className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-tam-canvas/40"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`mt-0.5 rounded-lg border p-1.5 shrink-0 ${
                        isBuktiCek
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      }`}
                    >
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-tam-brown-900 truncate">{att.judul}</div>
                      <div className="text-[10.5px] text-stone-600 truncate">
                        {att.fileName || (isBuktiCek ? 'bukti-cek.pdf' : 'dokumen-sj')} · {formatBytes(att.fileSize)}
                      </div>
                      <div className="text-[10px] text-tam-muted">
                        Diunggah oleh {att.createdByNama} · {formatDateTime(att.createdAt)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      loading={previewLoadingId === att.id}
                      onClick={() => handlePreview(att)}
                    >
                      <Eye className="h-3.5 w-3.5 text-tam-bronze" /> Lihat
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDownload(att)}>
                      <Download className="h-3.5 w-3.5" /> Unduh
                    </Button>
                    {canEdit && (
                      <Button
                        variant="ghost"
                        size="icon"
                        loading={deletingId === att.id}
                        onClick={() => handleDelete(att)}
                        title={`Hapus ${docLabel}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Area Pratinjau Inline */}
        {preview && (
          <div className="rounded-xl border border-tam-sand bg-stone-50 overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 bg-tam-brown-900 text-white text-[11px]">
              <span className="font-bold truncate">Pratinjau: {preview.fileName}</span>
              <button
                type="button"
                onClick={clearPreview}
                className="rounded p-0.5 hover:bg-white/15"
                title="Tutup pratinjau"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="p-2 flex items-center justify-center bg-stone-100 max-h-[60vh] overflow-auto">
              {preview.mimeType.includes('pdf') || preview.fileName.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={preview.url}
                  title={preview.fileName}
                  className="w-full h-[55vh] rounded border border-stone-300 bg-white"
                />
              ) : (
                <img
                  src={preview.url}
                  alt={preview.fileName}
                  className="max-h-[55vh] w-auto rounded border border-stone-300 bg-white object-contain"
                />
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
