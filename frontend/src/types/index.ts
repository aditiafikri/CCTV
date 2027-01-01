export type JenisTrayek = 'AKDP' | 'AKAP';
export type StatusArmada = 'AKTIF' | 'MAINTENANCE' | 'NONAKTIF';
export type TingkatAnomali = 'NORMAL' | 'PERLU_PEMERIKSAAN' | 'INDIKASI_PELANGGARAN';

export type StatusReportPenumpang =
  | 'BELUM_DIPERIKSA'
  | 'SEDANG_DIPERIKSA'
  | 'OKE'
  | 'NUMPANG_TRANSIT'
  | 'TIDAK_ADA_SJ'
  | 'TIDAK_ADA_CCTV'
  | 'MANIFEST_BELUM_FIX'
  | 'TIDAK_ADA_KETERANGAN'
  | 'PERLU_INVESTIGASI'
  | 'ADA_PELANGGARAN'
  | 'PERJALANAN_OFF'
  | 'SELESAI';

export type StatusMaintenance =
  | 'PENDING'
  | 'PROSES'
  | 'MENUNGGU_SPAREPART'
  | 'MENUNGGU_JADWAL_VISIT'
  | 'COMPLETE';

export type StatusPelanggaran =
  | 'BELUM_SELESAI'
  | 'PROSES'
  | 'MENUNGGU_KLARIFIKASI'
  | 'MENUNGGU_KEPUTUSAN'
  | 'SELESAI';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  fullName: string;
  jabatan?: string | null;
  phone?: string | null;
  roleId: number;
  roleCode: string;
  roleName: string;
  permissions: string[];
  lastLoginAt?: string | null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface TitikPemeriksaan {
  id?: number;
  urutan: number;
  kodeTitik?: string | null;
  namaTitik: string;
  tipeTitik: 'KEBERANGKATAN' | 'PERANTARA' | 'TRANSIT' | 'TUJUAN';
  isCountedForOccupancy: boolean;
}

export interface Trayek {
  id: number;
  kodeTrayek: string;
  namaTrayek: string;
  jenisTrayek: JenisTrayek;
  kotaAsal: string;
  kotaTujuan: string;
  jarakKm?: number | null;
  estimasiJam?: number | string | null;
  keterangan?: string | null;
  isActive: boolean;
  titikPemeriksaan: TitikPemeriksaan[];
  _count?: { armadas: number };
}

export interface AkapSeriCustomConfig {
  kotaA?: string;
  kotaB?: string;
  jamBerangkat?: string;
  jamPulang?: string;
  checkpoints?: string[];
  gabungKeSeri?: string | null;
}

export interface KatalogKelas {
  id: number;
  kodeSeri: string;
  namaSeri: string;
  kategoriKelas: string;
  jumlahSeat: number;
  konfigurasiSeat: string;
  fasilitas: string[];
  deskripsi?: string | null;
  warnaBadge: string;
  isActive: boolean;
  akapConfig?: AkapSeriCustomConfig | null;
  _count?: { armadaKelas: number };
}

export interface Armada {
  id: number;
  kodeArmada: string;
  platNomor: string;
  namaArmada: string;
  namaSopir?: string | null;
  jenisTrayek: JenisTrayek;
  trayekId: number;
  kapasitasKursi: number;
  tahunArmada?: number | null;
  status: StatusArmada;
  isSimulasi?: boolean;
  keterangan?: string | null;
  tanggalInput: string;
  trayek: Trayek;
  kelas?: KatalogKelas | null;
  histories?: { id: number; action: string; changedByNama: string; note?: string | null; createdAt: string }[];
  _count?: { reportPenumpangs: number; maintenanceCctvs: number; pelanggarans: number; buktiCctvs: number };
}

export interface ReportPenumpangTitik {
  id?: number;
  urutan: number;
  namaTitik: string;
  kodeTitik?: string | null;
  isTransit: boolean;
  jumlahLoket: number;
  jumlahManifest: number;
  jumlahCctv: number;
  selisihCctvManifest?: number;
  selisihManifestLoket?: number;
  selisihCctvLoket?: number;
  keterangan?: string | null;
}

export interface ReportPenumpangAttachment {
  id: number;
  tipe: string;
  judul: string;
  catatan?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  createdByNama: string;
  createdAt: string;
}

export interface ReportPenumpang {
  id: number;
  nomorReport: string;
  jenisTrayek: JenisTrayek;
  tanggalPerjalanan: string;
  jamKeberangkatan: string;
  armadaId?: number | null;
  isBackupArmada?: boolean;
  backupArmadaLabel?: string | null;
  trayekId: number;
  katalogKelasId?: number | null;
  namaSopir: string;
  namaCrew?: string | null;
  picMonitoringNama: string;
  slotUrutan?: number | null;
  arahRute?: string | null;
  warnaStatus?: 'HIJAU' | 'KUNING' | 'MERAH' | 'PUTIH';
  loketVal?: number | null;
  manifestVal?: number | null;
  cctvVal?: number | null;
  selisihTanya?: number | null;
  jumlahNumpangTransit?: number | null;
  jumlahAkhirPku?: number | null;
  jumlahAkhirDumai?: number | null;
  totalLoket: number;
  totalManifest: number;
  totalCctv: number;
  selisihCctvManifest: number;
  selisihManifestLoket: number;
  selisihCctvLoket: number;
  tingkatAnomali: TingkatAnomali;
  indikasiPesan?: string | null;
  statusReport: StatusReportPenumpang;
  isFinal: boolean;
  catatan?: string | null;
  hasilPemeriksaan?: string | null;
  armada?: { id: number; platNomor: string; namaArmada: string; namaSopir?: string | null; jenisTrayek: JenisTrayek; kapasitasKursi: number } | null;
  trayek: { id: number; kodeTrayek: string; namaTrayek: string };
  katalogKelas?: KatalogKelas | null;
  titiks: ReportPenumpangTitik[];
  pelanggaran?: { id: number; nomorLaporan: string; status: StatusPelanggaran } | null;
  details?: ReportPenumpangAttachment[];
  buktiLinks?: {
    buktiCctv: {
      id: number;
      kodeBukti: string;
      judul: string;
      tanggalKejadian: string;
      files: { id: number; originalName: string; kategori: string; fileSize: number }[];
      shareTokens: { token: string; isActive: boolean; expiresAt?: string | null }[];
    };
  }[];
  _count?: { buktiLinks: number; details: number };
}

export interface MaintenanceCctv {
  id: number;
  nomorLaporan: string;
  armadaId: number;
  jenisTrayek: JenisTrayek;
  jenisMasalah: string;
  tanggalLaporan: string;
  teknisiPic: string;
  tanggalVisit?: string | null;
  keterangan: string;
  catatanTeknisi?: string | null;
  status: StatusMaintenance;
  fotoKondisiName?: string | null;
  fotoKondisiPath?: string | null;
  fotoPerbaikanName?: string | null;
  fotoPerbaikanPath?: string | null;
  tanggalSelesai?: string | null;
  verifikatorNama?: string | null;
  catatanVerifikasi?: string | null;
  isArchived: boolean;
  archivedAt?: string | null;
  armada: Armada;
  kelas?: KatalogKelas | null;
  histories?: {
    id: number;
    action: string;
    statusSebelum?: string | null;
    statusSesudah?: string | null;
    catatan?: string | null;
    createdByNama: string;
    createdAt: string;
  }[];
}

export interface Pelanggaran {
  id: number;
  nomorLaporan: string;
  jenisTrayek: JenisTrayek;
  armadaId: number;
  reportPenumpangId?: number | null;
  trayekId: number;
  namaSopir: string;
  namaCrew?: string | null;
  tanggalKejadian: string;
  jamKeberangkatan?: string | null;
  picMonitoringNama: string;
  jenisPelanggaran: string;
  jumlahPenumpangTerkait: number;
  lokasiKejadian?: string | null;
  selisihPenumpang: number;
  findingReport: string;
  actionPlan: string;
  result?: string | null;
  resultDetail?: string | null;
  status: StatusPelanggaran;
  armada: { id: number; platNomor: string; namaArmada: string; jenisTrayek: JenisTrayek };
  trayek: { id: number; kodeTrayek: string; namaTrayek: string };
  katalogKelas?: KatalogKelas | null;
  reportPenumpang?: { id: number; nomorReport: string; selisihCctvManifest: number } | null;
  histories?: {
    id: number;
    action: string;
    statusSebelum?: string | null;
    statusSesudah?: string | null;
    catatan: string;
    fileName?: string | null;
    createdByNama: string;
    createdAt: string;
  }[];
  buktiLinks?: { buktiCctv: BuktiCctv }[];
  _count?: { buktiLinks: number; histories: number };
}

export interface BuktiCctvFile {
  id: number;
  kategori: 'VIDEO' | 'DOKUMEN_PDF';
  subKategori?: string | null;
  originalName: string;
  mimeType: string;
  fileSize: number;
  uploadStatus: string;
  createdAt: string;
}

export interface PublicShareToken {
  id: number;
  token: string;
  shareUrl: string;
  label?: string | null;
  isActive: boolean;
  isRevoked: boolean;
  allowDownload: boolean;
  expiresAt?: string | null;
  accessCount: number;
  lastAccessedAt?: string | null;
  createdByNama?: string | null;
  createdAt: string;
  _count?: { accessLogs: number };
}

export interface BuktiCctv {
  id: number;
  kodeBukti: string;
  judul: string;
  armadaId: number;
  jenisTrayek: JenisTrayek;
  tanggalKejadian: string;
  jamKejadian: string;
  ruteLabel: string;
  namaSopir: string;
  namaCrew?: string | null;
  picPengunggahNama: string;
  catatan?: string | null;
  armada: { id: number; platNomor: string; namaArmada: string; jenisTrayek: JenisTrayek };
  katalogKelas?: KatalogKelas | null;
  files: BuktiCctvFile[];
  reportLinks: { reportPenumpang: { id: number; nomorReport: string; tanggalPerjalanan: string } }[];
  pelanggaranLinks: { pelanggaran: { id: number; nomorLaporan: string; jenisPelanggaran: string } }[];
  shareTokens: PublicShareToken[];
}

export interface NotificationItem {
  id: number;
  type: 'INFO' | 'WARNING' | 'DANGER' | 'SUCCESS';
  module: string;
  title: string;
  message: string;
  linkPath?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: number;
  userNama: string;
  userRole?: string | null;
  action: string;
  module: string;
  entityType?: string | null;
  entityId?: string | null;
  description: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
}
