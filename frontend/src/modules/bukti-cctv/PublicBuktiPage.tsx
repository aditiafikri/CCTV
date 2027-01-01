import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { Video, FileText, Download, ShieldAlert, Calendar, MapPin, User, Bus, Lock } from 'lucide-react';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button, Card, Skeleton } from '@/components/ui';
import { SeriBadge, TrayekBadge } from '@/components/common/Badges';
import { formatDate, formatFileSize } from '@/utils/format';

interface PublicBuktiData {
  kodeBukti: string;
  judul: string;
  platNomor: string;
  namaArmada: string;
  jenisTrayek: 'AKDP' | 'AKAP';
  seri?: { kodeSeri: string; warnaBadge: string } | null;
  rute: string;
  tanggalKejadian: string;
  jamKejadian: string;
  namaSopir: string;
  catatan?: string | null;
  allowDownload: boolean;
  expiresAt?: string | null;
  files: {
    fileId: number;
    kategori: 'VIDEO' | 'DOKUMEN_PDF';
    subKategori?: string | null;
    originalName: string;
    mimeType: string;
    fileSize: number;
    streamUrl: string;
    downloadUrl: string | null;
  }[];
}

export const PublicBuktiPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicBuktiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{ name: string; url: string } | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await axios.get<{ data: PublicBuktiData }>(`/api/public/bukti/${token}`);
        setData(res.data.data);
        const firstVid = res.data.data.files.find((f) => f.kategori === 'VIDEO');
        if (firstVid) setActiveVideoUrl(firstVid.streamUrl);
      } catch (err) {
        if (axios.isAxiosError(err)) {
          setErrorMsg(
            (err.response?.data as { message?: string })?.message ||
              'Tautan bukti tidak ditemukan atau akses telah dicabut.'
          );
        } else {
          setErrorMsg('Gagal memuat bukti CCTV.');
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token]);

  return (
    <PublicLayout>
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      ) : errorMsg || !data ? (
        <Card className="p-10 text-center max-w-lg mx-auto space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Tautan Tidak Dapat Diakses</h2>
          <p className="text-sm text-stone-600 leading-relaxed">{errorMsg}</p>
          <p className="text-xs text-tam-muted pt-2">
            Jika Anda membutuhkan akses kembali, silakan hubungi tim Monitoring CCTV PT. Tunas Antarnusa Muda (PO TAM).
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Header Info */}
          <Card className="p-5 sm:p-6 border-t-4 border-t-tam-gold space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-tam-bronze bg-tam-gold-soft px-2.5 py-1 rounded-md border border-tam-gold/40">
                {data.kodeBukti}
              </span>
              <TrayekBadge jenis={data.jenisTrayek} />
              {data.jenisTrayek === 'AKAP' && data.seri && (
                <SeriBadge kodeSeri={data.seri.kodeSeri} warna={data.seri.warnaBadge} />
              )}
              {!data.allowDownload && (
                <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 border border-stone-200 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                  <Lock className="h-3 w-3" /> Hanya Lihat
                </span>
              )}
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-tam-brown-900">{data.judul}</h1>
              {data.catatan && (
                <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">{data.catatan}</p>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-tam-sand text-xs">
              <div className="flex items-start gap-2">
                <Bus className="h-4 w-4 text-tam-bronze shrink-0 mt-0.5" />
                <div>
                  <div className="text-tam-muted">Armada</div>
                  <div className="font-bold text-tam-brown-900">{data.platNomor}</div>
                  <div className="text-[11px] text-stone-600">{data.namaArmada}</div>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-tam-bronze shrink-0 mt-0.5" />
                <div>
                  <div className="text-tam-muted">Rute</div>
                  <div className="font-bold text-tam-brown-900">{data.rute}</div>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Calendar className="h-4 w-4 text-tam-bronze shrink-0 mt-0.5" />
                <div>
                  <div className="text-tam-muted">
                    {data.jamKejadian && data.jamKejadian !== '-' ? 'Tanggal & Jam' : 'Tanggal Kejadian'}
                  </div>
                  <div className="font-bold text-tam-brown-900">{formatDate(data.tanggalKejadian)}</div>
                  {data.jamKejadian && data.jamKejadian !== '-' && (
                    <div className="text-[11px] text-stone-600">Pukul {data.jamKejadian}</div>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-2">
                <User className="h-4 w-4 text-tam-bronze shrink-0 mt-0.5" />
                <div>
                  <div className="text-tam-muted">Nama Sopir</div>
                  <div className="font-bold text-tam-brown-900">{data.namaSopir}</div>
                </div>
              </div>
            </div>
          </Card>

          {/* Video Player */}
          {data.files.some((f) => f.kategori === 'VIDEO') && (
            <Card className="p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-bold text-tam-brown-900 flex items-center gap-2">
                <Video className="h-4 w-4 text-tam-bronze" /> Rekaman Bukti CCTV
              </h2>
              {activeVideoUrl && (
                <video
                  key={activeVideoUrl}
                  src={activeVideoUrl}
                  controls
                  controlsList={data.allowDownload ? undefined : 'nodownload'}
                  className="w-full max-h-[480px] rounded-xl bg-black"
                />
              )}
              <div className="flex flex-wrap gap-2">
                {data.files
                  .filter((f) => f.kategori === 'VIDEO')
                  .map((f) => (
                    <div key={f.fileId} className="inline-flex items-center gap-2 rounded-lg border border-tam-sand bg-tam-canvas px-3 py-1.5 text-xs">
                      <button
                        onClick={() => setActiveVideoUrl(f.streamUrl)}
                        className={`font-semibold ${activeVideoUrl === f.streamUrl ? 'text-tam-bronze' : 'text-tam-brown-900'}`}
                      >
                        ▶ {f.originalName} ({formatFileSize(f.fileSize)})
                      </button>
                      {f.downloadUrl && (
                        <a href={f.downloadUrl} className="text-tam-bronze hover:text-tam-brown-900" title="Download video">
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  ))}
              </div>
            </Card>
          )}

          {/* PDF Documents */}
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-tam-brown-900 flex items-center gap-2">
              <FileText className="h-4 w-4 text-red-600" /> Dokumen Pendukung (PDF)
            </h2>
            {data.files.filter((f) => f.kategori === 'DOKUMEN_PDF').length === 0 ? (
              <p className="text-xs text-tam-muted">Tidak ada dokumen PDF terlampir.</p>
            ) : (
              <div className="space-y-2">
                {data.files
                  .filter((f) => f.kategori === 'DOKUMEN_PDF')
                  .map((f) => (
                    <div key={f.fileId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-tam-sand bg-tam-canvas px-4 py-3 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="h-5 w-5 text-red-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-bold text-tam-brown-900 truncate">{f.originalName}</div>
                          <div className="text-[11px] text-tam-muted">{f.subKategori || 'Dokumen PDF'} • {formatFileSize(f.fileSize)}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button variant="outline" size="sm" onClick={() => setPreviewPdf({ name: f.originalName, url: f.streamUrl })}>
                          Lihat PDF
                        </Button>
                        {f.downloadUrl && (
                          <a href={f.downloadUrl} className="inline-flex items-center gap-1.5 rounded-lg bg-tam-brown-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-tam-brown-700">
                            <Download className="h-3.5 w-3.5" /> Download PDF
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
            {previewPdf && (
              <div className="pt-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-tam-brown-900">
                  <span>Preview: {previewPdf.name}</span>
                  <button onClick={() => setPreviewPdf(null)} className="text-red-600 hover:underline">Tutup Preview</button>
                </div>
                <iframe src={previewPdf.url} className="w-full h-[520px] rounded-xl border border-tam-sand" title={previewPdf.name} />
              </div>
            )}
          </Card>

          {data.expiresAt && (
            <p className="text-center text-[11px] text-tam-muted">
              Tautan bukti ini berlaku hingga <strong>{formatDate(data.expiresAt)}</strong>.
            </p>
          )}
        </div>
      )}
    </PublicLayout>
  );
};
