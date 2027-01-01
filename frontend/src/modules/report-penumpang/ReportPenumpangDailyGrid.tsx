import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  useImperativeHandle,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  GripVertical,
  ArrowUpDown,
  Plus,
  Save,
  Trash2,
  ShieldAlert,
  Sparkles,
  Copy,
  CheckCircle2,
  CalendarDays,
  RefreshCw,
  RotateCcw,
  StickyNote,
  X,
  Pencil,
  BusFront,
  FileCheck2,
  Upload,
  FileText,
} from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { Armada, JenisTrayek, ReportPenumpang, ReportPenumpangAttachment, StatusReportPenumpang, Trayek } from '@/types';
import { Button, Card, Modal } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import { toInputDate } from '@/utils/format';
import { ReportDocModal, ReportDocMode } from './ReportDocModal';
import {
  postDailySheetKeepalive,
  ReportGridHandle,
  toPayloadNonNegInt,
  toPayloadSignedInt,
} from './autoSaveUtils';

type WarnaStatus = 'HIJAU' | 'KUNING' | 'MERAH' | 'PUTIH';

interface GridRow {
  localId: string;
  id?: number | null;
  slotUrutan: number;
  armadaId: number | '';
  isBackupArmada?: boolean;
  backupArmadaLabel?: string;
  arahRute: string;
  namaSopir: string;
  jamKeberangkatan: string;
  loketVal: string;
  manifestVal: string;
  cctvVal: string;
  selisihTanya: string;
  jumlahNumpangTransit: string;
  jumlahAkhirPku: string;
  jumlahAkhirDumai: string;
  statusReport: StatusReportPenumpang;
  warnaStatus: WarnaStatus;
  manualColor: boolean;
  catatan: string;
  sjFiles: ReportPenumpangAttachment[];
  buktiCekFiles: ReportPenumpangAttachment[];
  pelanggaran?: { id: number; nomorLaporan: string; status: string } | null;
}

const DEFAULT_AKDP_TIMES = [
  '05.30', '07.00', '09.00', '10.00', '11.00', '13.00',
  '14.00', '15.00', '16.00', '17.00', '19.00', '20.00',
];

const KETERANGAN_OPTIONS: {
  value: StatusReportPenumpang;
  label: string;
  pillClass: string;
  defaultColor: WarnaStatus;
}[] = [
  { value: 'BELUM_DIPERIKSA', label: '— Kosong —', pillClass: 'bg-white text-stone-500 border-stone-200', defaultColor: 'PUTIH' },
  { value: 'OKE', label: 'Oke', pillClass: 'bg-emerald-700 text-white border-emerald-800', defaultColor: 'HIJAU' },
  { value: 'MANIFEST_BELUM_FIX', label: 'Manifest Belum Fix', pillClass: 'bg-amber-200 text-amber-950 border-amber-400', defaultColor: 'KUNING' },
  { value: 'TIDAK_ADA_KETERANGAN', label: 'Tanpa Keterangan', pillClass: 'bg-slate-600 text-white border-slate-700', defaultColor: 'KUNING' },
  { value: 'NUMPANG_TRANSIT', label: 'Numpang & Transit', pillClass: 'bg-blue-700 text-white border-blue-800', defaultColor: 'HIJAU' },
  { value: 'TIDAK_ADA_CCTV', label: 'Tidak Ada CCTV', pillClass: 'bg-amber-950 text-amber-50 border-amber-900', defaultColor: 'HIJAU' },
  { value: 'TIDAK_ADA_SJ', label: 'Tidak Ada SJ', pillClass: 'bg-orange-600 text-white border-orange-700', defaultColor: 'KUNING' },
  { value: 'PERJALANAN_OFF', label: 'Off', pillClass: 'bg-stone-500 text-white border-stone-600', defaultColor: 'PUTIH' },
];

const WARNA_PLATE_BG: Record<WarnaStatus, string> = {
  HIJAU: 'bg-emerald-400/85 text-stone-950 border-emerald-600',
  KUNING: 'bg-yellow-300 text-stone-950 border-amber-500',
  MERAH: 'bg-red-500 text-white border-red-700',
  PUTIH: 'bg-white text-stone-900 border-stone-300',
};

const WARNA_DOT: Record<WarnaStatus, string> = {
  HIJAU: 'bg-emerald-500',
  KUNING: 'bg-yellow-400',
  MERAH: 'bg-red-500',
  PUTIH: 'bg-white border border-stone-400',
};

function parseNullableNum(v: string): number | null {
  const trimmed = v.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.floor(n));
}

function parseTimeToMinutes(jam: string): number {
  const m = /(\d{1,2})[.:](\d{2})/.exec(jam.trim());
  if (!m) return 9999;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Menguraikan total penumpang numpang/transit dari catatan multi-kategori.
 * Contoh: "1 transit\n1 supir numpang" -> 2, "1 transit, 1 supir numpang" -> 2, "13 transit" -> 13.
 */
function parseTransitNoteTotal(text: string): number | null {
  const parts = text
    .split(/\r?\n|,|;|\+/)
    .map((p) => p.trim())
    .filter(Boolean);
  let sum = 0;
  let found = false;
  for (const part of parts) {
    const m = /^(\d+)\b/.exec(part);
    if (m) {
      sum += Number(m[1]);
      found = true;
    }
  }
  return found ? sum : null;
}

const TRANSIT_QUICK_CATEGORIES = [
  'transit',
  'supir numpang',
  'crew numpang',
  'karyawan',
  'anak/bayi',
];

function computePopupPos(rect: DOMRect, popupWidth = 320, popupHeight = 290) {
  const margin = 12;
  let left = rect.right + 6;
  if (left + popupWidth > window.innerWidth - margin) {
    left = Math.max(margin, rect.left - popupWidth - 6);
  }
  let top = rect.top - 4;
  if (top + popupHeight > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - popupHeight - margin);
  }
  return { top, left };
}

function formatIndoDayHeader(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const hari = d.toLocaleDateString('id-ID', { weekday: 'long' }).toUpperCase();
  return `${hari}, ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

function addDays(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function computeAutoWarnaStatus(
  statusReport: StatusReportPenumpang,
  loket: number | null,
  manifest: number | null,
  autoTanya: number | null
): WarnaStatus {
  const hasExcessCctv = autoTanya !== null && autoTanya > 0;
  const loketMatchManifest = loket !== null && manifest !== null && loket === manifest;

  // MERAH: Tidak Ada SJ, Tanpa Keterangan, Ada Pelanggaran, atau penumpang CCTV berlebih tanpa penjelasan
  if (
    statusReport === 'ADA_PELANGGARAN' ||
    statusReport === 'TIDAK_ADA_SJ' ||
    statusReport === 'TIDAK_ADA_KETERANGAN' ||
    hasExcessCctv
  ) {
    return 'MERAH';
  }

  // PUTIH: Off atau belum diperiksa (tanpa kelebihan CCTV)
  if (statusReport === 'PERJALANAN_OFF' || statusReport === 'BELUM_DIPERIKSA') {
    return 'PUTIH';
  }

  // KUNING: Manifest Belum Fix / Perlu Investigasi / Sedang Diperiksa
  if (
    statusReport === 'MANIFEST_BELUM_FIX' ||
    statusReport === 'PERLU_INVESTIGASI' ||
    statusReport === 'SEDANG_DIPERIKSA'
  ) {
    return 'KUNING';
  }

  // TIDAK_ADA_CCTV: HIJAU hanya jika loket dan manifest sesuai
  if (statusReport === 'TIDAK_ADA_CCTV') {
    return loketMatchManifest ? 'HIJAU' : 'KUNING';
  }

  // NUMPANG_TRANSIT: HIJAU jika loket == manifest & sinkron dg CCTV
  if (statusReport === 'NUMPANG_TRANSIT') {
    return loketMatchManifest && (autoTanya === null || autoTanya === 0) ? 'HIJAU' : 'KUNING';
  }

  // OKE / SELESAI
  if (statusReport === 'OKE' || statusReport === 'SELESAI') {
    const loketOk = loket === null || manifest === null || loket === manifest;
    const cctvOk = autoTanya === null || autoTanya === 0;
    return loketOk && cctvOk ? 'HIJAU' : 'KUNING';
  }

  return 'PUTIH';
}

function computeRowPreview(r: GridRow) {
  const loket = parseNullableNum(r.loketVal);
  const manifest = parseNullableNum(r.manifestVal);
  const cctv = r.statusReport === 'TIDAK_ADA_CCTV' ? null : parseNullableNum(r.cctvVal);
  const transitCount = r.statusReport === 'NUMPANG_TRANSIT' ? (parseNullableNum(r.jumlahNumpangTransit) ?? 0) : 0;
  const isDumai = r.arahRute.toUpperCase().startsWith('DUMAI');

  let autoTanya: number | null = null;
  if (r.statusReport !== 'TIDAK_ADA_CCTV' && cctv !== null && manifest !== null) {
    autoTanya = cctv - manifest - transitCount;
  }

  // Jumlah Akhir mengikuti data LOKET (fallback ke manifest / cctv jika loket kosong)
  let autoAkhir: number | null = null;
  if (r.statusReport === 'PERJALANAN_OFF') {
    autoAkhir = null;
  } else {
    autoAkhir = loket ?? manifest ?? cctv ?? null;
  }

  const pkuVal = !isDumai ? (parseNullableNum(r.jumlahAkhirPku) ?? autoAkhir) : null;
  const dumaiVal = isDumai ? (parseNullableNum(r.jumlahAkhirDumai) ?? autoAkhir) : null;

  return {
    tanyaDisplay:
      r.statusReport === 'TIDAK_ADA_CCTV'
        ? ''
        : r.selisihTanya.trim() !== ''
        ? r.selisihTanya
        : autoTanya !== null
        ? String(autoTanya)
        : '',
    tanyaNum:
      r.statusReport === 'TIDAK_ADA_CCTV'
        ? null
        : r.selisihTanya.trim() !== ''
        ? Number(r.selisihTanya)
        : autoTanya,
    autoTanya,
    autoWarna: computeAutoWarnaStatus(r.statusReport, loket, manifest, autoTanya),
    transitCount,
    pkuNum: pkuVal,
    dumaiNum: dumaiVal,
    manifest,
    cctv,
    loket,
    isDumai,
  };
}

function makeLocalId() {
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toGridRow(r: ReportPenumpang, idx: number): GridRow {
  return {
    localId: `db-${r.id}`,
    id: r.id,
    slotUrutan: r.slotUrutan ?? idx + 1,
    armadaId: r.armadaId ?? '',
    isBackupArmada: Boolean(r.isBackupArmada),
    backupArmadaLabel: r.backupArmadaLabel || '',
    arahRute: r.arahRute || r.trayek.kodeTrayek.replace('-', ' - '),
    namaSopir: r.namaSopir || '',
    jamKeberangkatan: (r.jamKeberangkatan || '').replace(':', '.').replace(/\s*WIB/i, ''),
    loketVal: r.loketVal !== null && r.loketVal !== undefined ? String(r.loketVal) : '',
    manifestVal: r.manifestVal !== null && r.manifestVal !== undefined ? String(r.manifestVal) : '',
    cctvVal: r.statusReport === 'TIDAK_ADA_CCTV' ? '' : (r.cctvVal !== null && r.cctvVal !== undefined ? String(r.cctvVal) : ''),
    selisihTanya: r.statusReport === 'TIDAK_ADA_CCTV' ? '' : (r.selisihTanya !== null && r.selisihTanya !== undefined ? String(r.selisihTanya) : ''),
    jumlahNumpangTransit: r.jumlahNumpangTransit !== null && r.jumlahNumpangTransit !== undefined ? String(r.jumlahNumpangTransit) : '',
    jumlahAkhirPku: r.jumlahAkhirPku !== null && r.jumlahAkhirPku !== undefined ? String(r.jumlahAkhirPku) : '',
    jumlahAkhirDumai: r.jumlahAkhirDumai !== null && r.jumlahAkhirDumai !== undefined ? String(r.jumlahAkhirDumai) : '',
    statusReport: r.statusReport,
    warnaStatus: (r.warnaStatus as WarnaStatus) || 'PUTIH',
    manualColor: true,
    catatan: r.catatan || '',
    sjFiles: (r.details || []).filter((d) => d.tipe === 'ATTACHMENT'),
    buktiCekFiles: (r.details || []).filter((d) => d.tipe === 'BUKTI_CEK'),
    pelanggaran: r.pelanggaran ?? null,
  };
}

interface Props {
  jenisTrayek: JenisTrayek;
  armadas: Armada[];
  trayeks: Trayek[];
  tanggal?: string;
  onTanggalChange?: (nextDate: string) => void;
  onEscalate: (report: ReportPenumpang) => void;
  onSaved?: () => void;
}

export const ReportPenumpangDailyGrid = React.forwardRef<ReportGridHandle, Props>(({
  jenisTrayek,
  armadas,
  trayeks,
  tanggal: controlledTanggal,
  onTanggalChange,
  onEscalate,
  onSaved,
}, ref) => {
  const { hasPermission } = useAuth();
  const canSave = hasPermission('report.create');
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [internalTanggal, setInternalTanggal] = useState<string>('2026-12-01');
  const tanggal = controlledTanggal ?? internalTanggal;
  const setTanggal = useCallback(
    (next: string) => {
      if (onTanggalChange) {
        onTanggalChange(next);
      } else {
        setInternalTanggal(next);
      }
    },
    [onTanggalChange]
  );
  const [rows, setRows] = useState<GridRow[]>([]);
  const [deletedIds, setDeletedIds] = useState<number[]>([]);
  const [drivers, setDrivers] = useState<string[]>([]);
  const [manualManifestPku, setManualManifestPku] = useState<string>('');
  const [manualManifestDumai, setManualManifestDumai] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [editVersion, setEditVersion] = useState(0);

  // Version, concurrency & latest refs untuk auto-save tanpa ganggu fokus kursor
  const editVersionRef = useRef(0);
  const lastSavedVersionRef = useRef(0);
  const inFlightPromiseRef = useRef<Promise<GridRow[] | null> | null>(null);
  const inFlightVersionRef = useRef(-1);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  const rowsRef = useRef<GridRow[]>(rows);
  rowsRef.current = rows;
  const deletedIdsRef = useRef<number[]>(deletedIds);
  deletedIdsRef.current = deletedIds;
  const manualManifestPkuRef = useRef(manualManifestPku);
  manualManifestPkuRef.current = manualManifestPku;
  const manualManifestDumaiRef = useRef(manualManifestDumai);
  manualManifestDumaiRef.current = manualManifestDumai;
  const tanggalRef = useRef(tanggal);
  tanggalRef.current = tanggal;
  const jenisTrayekRef = useRef(jenisTrayek);
  jenisTrayekRef.current = jenisTrayek;
  const canSaveRef = useRef(canSave);
  canSaveRef.current = canSave;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  const markDirty = useCallback(() => {
    editVersionRef.current += 1;
    setEditVersion(editVersionRef.current);
    setDirty(true);
  }, []);

  // Drag-and-drop state
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Google Sheets-style floating Note Popup & Hover Preview
  const [notePopup, setNotePopup] = useState<{ localId: string; top: number; left: number } | null>(null);
  const [hoverNote, setHoverNote] = useState<{ localId: string; top: number; left: number } | null>(null);

  // Armada Backup / Pariwisata modal (tidak tersimpan ke Data Armada)
  const [backupModal, setBackupModal] = useState<{
    targetLocalId: string | null;
    platNomor: string;
    namaBus: string;
    namaSopir: string;
    jamKeberangkatan: string;
    arahRute: string;
  } | null>(null);

  // Modal Dokumen (SJ & PDF Bukti Pengecekan) per armada
  const [docModal, setDocModal] = useState<{ localId: string; mode: ReportDocMode } | null>(null);

  const tableRef = useRef<HTMLTableElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const notePopupRef = useRef<HTMLDivElement>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const ketCellRefs = useRef<Record<string, HTMLTableCellElement | null>>({});

  const openNotePopupFor = useCallback((localId: string, anchorEl?: HTMLElement | null) => {
    const el = anchorEl || ketCellRefs.current[localId];
    const rect = el ? el.getBoundingClientRect() : new DOMRect(window.innerWidth / 2 - 160, 200, 160, 32);
    const pos = computePopupPos(rect, 320, 300);
    setHoverNote(null);
    setNotePopup({ localId, ...pos });
  }, []);

  useEffect(() => {
    if (!notePopup) return;
    setTimeout(() => noteTextareaRef.current?.focus(), 20);
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const insidePopup = notePopupRef.current?.contains(target);
      const insideAnchor = ketCellRefs.current[notePopup.localId]?.contains(target);
      if (!insidePopup && !insideAnchor) {
        setNotePopup(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
        e.preventDefault();
        setNotePopup(null);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notePopup]);

  const tabArmadas = useMemo(
    () => armadas.filter((a) => a.jenisTrayek === jenisTrayek).sort((a, b) => a.platNomor.localeCompare(b.platNomor)),
    [armadas, jenisTrayek]
  );

  const akapRuteOptions = useMemo(
    () => trayeks.filter((t) => t.jenisTrayek === 'AKAP').map((t) => t.kodeTrayek.replace('-', ' - ')),
    [trayeks]
  );

  const loadSheet = useCallback(
    async (tgl: string) => {
      setLoading(true);
      try {
        const res = await api.get<{
          tanggal: string;
          rows: ReportPenumpang[];
          draftRows?: Partial<GridRow>[];
          drivers: string[];
          manualManifest?: { manifestPku: number | null; manifestDumai: number | null };
        }>('/report-penumpang/daily-sheet', {
          params: { jenisTrayek, tanggal: tgl },
        });
        const dbGridRows = res.data.rows.map(toGridRow);
        const draftGridRows: GridRow[] = (res.data.draftRows || []).map((d, i) => ({
          localId: d.localId || makeLocalId(),
          slotUrutan: Number(d.slotUrutan) || dbGridRows.length + i + 1,
          armadaId: '',
          arahRute: d.arahRute || (jenisTrayek === 'AKDP' ? 'PKU - DUMAI' : 'PKU - SUKABUMI'),
          namaSopir: d.namaSopir || '',
          jamKeberangkatan: d.jamKeberangkatan || '06.30',
          loketVal: d.loketVal !== null && d.loketVal !== undefined ? String(d.loketVal) : '',
          manifestVal: d.manifestVal !== null && d.manifestVal !== undefined ? String(d.manifestVal) : '',
          cctvVal: d.cctvVal !== null && d.cctvVal !== undefined ? String(d.cctvVal) : '',
          selisihTanya: d.selisihTanya !== null && d.selisihTanya !== undefined ? String(d.selisihTanya) : '',
          jumlahNumpangTransit:
            d.jumlahNumpangTransit !== null && d.jumlahNumpangTransit !== undefined
              ? String(d.jumlahNumpangTransit)
              : '',
          jumlahAkhirPku:
            d.jumlahAkhirPku !== null && d.jumlahAkhirPku !== undefined ? String(d.jumlahAkhirPku) : '',
          jumlahAkhirDumai:
            d.jumlahAkhirDumai !== null && d.jumlahAkhirDumai !== undefined ? String(d.jumlahAkhirDumai) : '',
          statusReport: (d.statusReport as StatusReportPenumpang) || 'BELUM_DIPERIKSA',
          warnaStatus: (d.warnaStatus as WarnaStatus) || 'PUTIH',
          manualColor: Boolean(d.manualColor),
          catatan: d.catatan || '',
          sjFiles: [],
          buktiCekFiles: [],
        }));

        const merged = [...dbGridRows, ...draftGridRows]
          .sort((a, b) => a.slotUrutan - b.slotUrutan)
          .map((r, i) => ({ ...r, slotUrutan: i + 1 }));

        setRows(merged);
        setDrivers(res.data.drivers || []);
        setManualManifestPku(
          res.data.manualManifest?.manifestPku !== null && res.data.manualManifest?.manifestPku !== undefined
            ? String(res.data.manualManifest.manifestPku)
            : ''
        );
        setManualManifestDumai(
          res.data.manualManifest?.manifestDumai !== null && res.data.manualManifest?.manifestDumai !== undefined
            ? String(res.data.manualManifest.manifestDumai)
            : ''
        );
        setDeletedIds([]);
        setDirty(false);
        editVersionRef.current = 0;
        lastSavedVersionRef.current = 0;
        setEditVersion(0);
      } catch (err) {
        toastRef.current.error(getApiError(err, 'Gagal memuat sheet report harian.'));
      } finally {
        setLoading(false);
      }
    },
    [jenisTrayek]
  );

  useEffect(() => {
    loadSheet(tanggal);
  }, [tanggal, jenisTrayek, loadSheet]);

  const buildDailyPayload = useCallback(
    (
      targetRows: GridRow[],
      targetDeletedIds: number[],
      targetManPku: string,
      targetManDumai: string
    ): Record<string, unknown> | null => {
      const payloadRows: Record<string, unknown>[] = [];
      const draftRows: Record<string, unknown>[] = [];

      targetRows.forEach((r, idx) => {
        const urutan = idx + 1;
        const base = {
          slotUrutan: urutan,
          arahRute: r.arahRute,
          namaSopir: r.namaSopir.trim(),
          jamKeberangkatan: r.jamKeberangkatan.trim() || '00.00',
          loketVal: toPayloadNonNegInt(r.loketVal),
          manifestVal: toPayloadNonNegInt(r.manifestVal),
          cctvVal: toPayloadNonNegInt(r.cctvVal),
          selisihTanya: toPayloadSignedInt(r.selisihTanya),
          jumlahNumpangTransit:
            r.statusReport === 'NUMPANG_TRANSIT' ? toPayloadNonNegInt(r.jumlahNumpangTransit) : null,
          jumlahAkhirPku: toPayloadNonNegInt(r.jumlahAkhirPku),
          jumlahAkhirDumai: toPayloadNonNegInt(r.jumlahAkhirDumai),
          warnaStatus: r.warnaStatus,
          manualColor: r.manualColor,
          statusReport: r.statusReport,
          catatan: r.catatan.trim() || null,
        };
        if (r.armadaId !== '') {
          payloadRows.push({
            id: r.id ?? undefined,
            armadaId: Number(r.armadaId),
            isBackupArmada: false,
            backupArmadaLabel: null,
            ...base,
          });
        } else if (r.isBackupArmada && (r.backupArmadaLabel || '').trim() !== '') {
          payloadRows.push({
            id: r.id ?? undefined,
            armadaId: null,
            isBackupArmada: true,
            backupArmadaLabel: (r.backupArmadaLabel || '').trim(),
            ...base,
          });
        } else {
          draftRows.push({ localId: r.localId, ...base });
        }
      });

      const manPku = toPayloadNonNegInt(targetManPku);
      const manDumai = toPayloadNonNegInt(targetManDumai);

      if (
        payloadRows.length === 0 &&
        draftRows.length === 0 &&
        targetDeletedIds.length === 0 &&
        targetManPku.trim() === '' &&
        targetManDumai.trim() === ''
      ) {
        return null;
      }

      return {
        jenisTrayek: jenisTrayekRef.current,
        tanggalPerjalanan: tanggalRef.current,
        rows: payloadRows,
        draftRows,
        deletedIds: targetDeletedIds,
        manualManifest: {
          manifestPku: manPku,
          manifestDumai: manDumai,
        },
      };
    },
    []
  );

  const patchDbIdsOntoRows = useCallback((prev: GridRow[], dbRows: ReportPenumpang[]): GridRow[] => {
    const existingIds = new Set(prev.filter((r) => Boolean(r.id)).map((r) => r.id!));
    const newDbRows = dbRows.filter((d) => !existingIds.has(d.id));
    if (newDbRows.length === 0) return prev;
    const normJam = (j: string) => (j || '').replace(':', '.').replace(/\s*WIB/i, '').trim();
    const usedIds = new Set<number>();
    let changed = false;

    const patched = prev.map((r) => {
      if (r.id) return r;
      const hasArmada =
        r.armadaId !== '' || (r.isBackupArmada && (r.backupArmadaLabel || '').trim() !== '');
      if (!hasArmada) return r;

      const match =
        newDbRows.find(
          (d) =>
            !usedIds.has(d.id) &&
            (d.slotUrutan ?? -1) === r.slotUrutan &&
            normJam(d.jamKeberangkatan) === normJam(r.jamKeberangkatan) &&
            (d.arahRute || '').toUpperCase() === r.arahRute.toUpperCase()
        ) ||
        newDbRows.find(
          (d) =>
            !usedIds.has(d.id) &&
            ((r.armadaId !== '' && d.armadaId === Number(r.armadaId)) ||
              (r.isBackupArmada && d.backupArmadaLabel === r.backupArmadaLabel)) &&
            normJam(d.jamKeberangkatan) === normJam(r.jamKeberangkatan)
        );
      if (!match) return r;
      usedIds.add(match.id);
      changed = true;
      return {
        ...r,
        id: match.id,
        pelanggaran: match.pelanggaran ?? r.pelanggaran,
      };
    });

    return changed ? patched : prev;
  }, []);

  const saveRowsToServer = useCallback(
    async (
      targetRows: GridRow[],
      options?: { silent?: boolean; skipStateMerge?: boolean; mode?: 'manual' | 'auto' | 'flush' }
    ): Promise<GridRow[] | null> => {
      const mode = options?.mode ?? 'manual';

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (inFlightPromiseRef.current) {
        if (mode === 'auto') {
          return null;
        }
        await inFlightPromiseRef.current;
        if (mode === 'flush' && editVersionRef.current <= lastSavedVersionRef.current) {
          return null;
        }
        targetRows = rowsRef.current;
      }

      const versionAtStart = editVersionRef.current;
      const deletedAtStart = [...deletedIdsRef.current];
      const manPkuSnapshot = manualManifestPkuRef.current;
      const manDumaiSnapshot = manualManifestDumaiRef.current;

      const payload = buildDailyPayload(targetRows, deletedAtStart, manPkuSnapshot, manDumaiSnapshot);
      if (!payload) {
        lastSavedVersionRef.current = Math.max(lastSavedVersionRef.current, versionAtStart);
        if (!unmountedRef.current && editVersionRef.current === versionAtStart) {
          setDirty(false);
        }
        if (!options?.silent && mode === 'manual') {
          toastRef.current.warning('Belum ada baris atau slot jadwal untuk disimpan.');
        }
        return null;
      }

      inFlightVersionRef.current = versionAtStart;
      if (!unmountedRef.current) setSaving(true);

      let latestDbRows: ReportPenumpang[] = [];

      const runPromise = (async (): Promise<GridRow[] | null> => {
        try {
          const res = await api.post<{
            rows: ReportPenumpang[];
            draftRows?: Partial<GridRow>[];
            message: string;
            manualManifest?: { manifestPku: number | null; manifestDumai: number | null };
          }>('/report-penumpang/daily-sheet/save', payload);

          latestDbRows = res.data.rows || [];
          lastSavedVersionRef.current = Math.max(lastSavedVersionRef.current, versionAtStart);

          if (!unmountedRef.current) {
            setDeletedIds((prev) => prev.filter((id) => !deletedAtStart.includes(id)));
          } else {
            deletedIdsRef.current = deletedIdsRef.current.filter((id) => !deletedAtStart.includes(id));
          }

          if (mode === 'auto') {
            if (!unmountedRef.current) {
              setRows((prev) => patchDbIdsOntoRows(prev, latestDbRows));
              if (editVersionRef.current === versionAtStart) {
                setDirty(false);
              }
            }
            return null;
          }

          if (!options?.skipStateMerge) {
            const dbGridRows = latestDbRows.map(toGridRow);
            const returnedDrafts: GridRow[] = (res.data.draftRows || []).map((d, i) => ({
              localId: d.localId || makeLocalId(),
              slotUrutan: Number(d.slotUrutan) || dbGridRows.length + i + 1,
              armadaId: '',
              arahRute: d.arahRute || (jenisTrayekRef.current === 'AKDP' ? 'PKU - DUMAI' : 'PKU - SUKABUMI'),
              namaSopir: d.namaSopir || '',
              jamKeberangkatan: d.jamKeberangkatan || '06.30',
              loketVal: d.loketVal !== null && d.loketVal !== undefined ? String(d.loketVal) : '',
              manifestVal: d.manifestVal !== null && d.manifestVal !== undefined ? String(d.manifestVal) : '',
              cctvVal: d.cctvVal !== null && d.cctvVal !== undefined ? String(d.cctvVal) : '',
              selisihTanya: d.selisihTanya !== null && d.selisihTanya !== undefined ? String(d.selisihTanya) : '',
              jumlahNumpangTransit:
                d.jumlahNumpangTransit !== null && d.jumlahNumpangTransit !== undefined
                  ? String(d.jumlahNumpangTransit)
                  : '',
              jumlahAkhirPku:
                d.jumlahAkhirPku !== null && d.jumlahAkhirPku !== undefined ? String(d.jumlahAkhirPku) : '',
              jumlahAkhirDumai:
                d.jumlahAkhirDumai !== null && d.jumlahAkhirDumai !== undefined ? String(d.jumlahAkhirDumai) : '',
              statusReport: (d.statusReport as StatusReportPenumpang) || 'BELUM_DIPERIKSA',
              warnaStatus: (d.warnaStatus as WarnaStatus) || 'PUTIH',
              manualColor: Boolean(d.manualColor),
              catatan: d.catatan || '',
              sjFiles: [],
              buktiCekFiles: [],
            }));
            const mergedSaved = [...dbGridRows, ...returnedDrafts]
              .sort((a, b) => a.slotUrutan - b.slotUrutan)
              .map((r, i) => ({ ...r, slotUrutan: i + 1 }));
            if (!unmountedRef.current) {
              setRows(mergedSaved);
              if (res.data.manualManifest) {
                setManualManifestPku(
                  res.data.manualManifest.manifestPku !== null ? String(res.data.manualManifest.manifestPku) : ''
                );
                setManualManifestDumai(
                  res.data.manualManifest.manifestDumai !== null ? String(res.data.manualManifest.manifestDumai) : ''
                );
              }
              if (editVersionRef.current === versionAtStart) {
                setDirty(false);
              }
            }
            if (!options?.silent) {
              toastRef.current.success(`${res.data.message} Laporan Okupansi otomatis terupdate.`);
            }
            if (mode === 'manual') onSaved?.();
            return mergedSaved;
          }

          if (!unmountedRef.current && editVersionRef.current === versionAtStart) {
            setDirty(false);
          }
          if (!options?.silent) {
            toastRef.current.success(`${res.data.message} Laporan Okupansi otomatis terupdate.`);
          }
          if (mode === 'manual') onSaved?.();
          return null;
        } catch (err) {
          toastRef.current.error(getApiError(err, 'Gagal menyimpan sheet harian.'));
          return null;
        } finally {
          inFlightPromiseRef.current = null;
          inFlightVersionRef.current = -1;
          if (!unmountedRef.current) setSaving(false);

          // Jika ada ketikan baru selama request berjalan
          if (
            editVersionRef.current > lastSavedVersionRef.current &&
            canSaveRef.current &&
            !loadingRef.current
          ) {
            if (unmountedRef.current) {
              const patchedRows = patchDbIdsOntoRows(rowsRef.current, latestDbRows);
              const latestPayload = buildDailyPayload(
                patchedRows,
                deletedIdsRef.current,
                manualManifestPkuRef.current,
                manualManifestDumaiRef.current
              );
              if (latestPayload) {
                lastSavedVersionRef.current = editVersionRef.current;
                postDailySheetKeepalive(latestPayload).catch(() => {});
              }
            } else {
              if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
              debounceTimerRef.current = setTimeout(() => {
                saveRowsToServer(rowsRef.current, { silent: true, mode: 'auto' });
              }, 800);
            }
          }
        }
      })();

      inFlightPromiseRef.current = runPromise;
      return runPromise;
    },
    [buildDailyPayload, patchDbIdsOntoRows, onSaved]
  );

  const flushSave = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (inFlightPromiseRef.current) {
      await inFlightPromiseRef.current;
    }
    if (
      canSaveRef.current &&
      !loadingRef.current &&
      editVersionRef.current > lastSavedVersionRef.current
    ) {
      await saveRowsToServer(rowsRef.current, {
        silent: true,
        skipStateMerge: true,
        mode: 'flush',
      });
    }
  }, [saveRowsToServer]);

  useImperativeHandle(ref, () => ({ flushSave }), [flushSave]);

  const handleSaveAll = useCallback(
    () => saveRowsToServer(rowsRef.current, { mode: 'manual' }),
    [saveRowsToServer]
  );

  // Auto-save debounce 800ms setelah perubahan terakhir
  useEffect(() => {
    if (loading || !canSave || editVersion <= lastSavedVersionRef.current) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      saveRowsToServer(rowsRef.current, { silent: true, mode: 'auto' });
    }, 800);
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [editVersion, loading, canSave, saveRowsToServer]);

  // Flush saat tab browser disembunyikan / ditutup
  useEffect(() => {
    const flushKeepalive = () => {
      if (
        !canSaveRef.current ||
        loadingRef.current ||
        editVersionRef.current <= lastSavedVersionRef.current ||
        inFlightVersionRef.current === editVersionRef.current
      ) {
        return;
      }
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const payload = buildDailyPayload(
        rowsRef.current,
        deletedIdsRef.current,
        manualManifestPkuRef.current,
        manualManifestDumaiRef.current
      );
      if (payload) {
        lastSavedVersionRef.current = editVersionRef.current;
        postDailySheetKeepalive(payload).catch(() => {});
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushKeepalive();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushKeepalive);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushKeepalive);
    };
  }, [buildDailyPayload]);

  // Flush saat komponen di-unmount (pindah menu sidebar / panel lain)
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (inFlightPromiseRef.current) {
        return;
      }
      if (
        canSaveRef.current &&
        !loadingRef.current &&
        editVersionRef.current > lastSavedVersionRef.current
      ) {
        const payload = buildDailyPayload(
          rowsRef.current,
          deletedIdsRef.current,
          manualManifestPkuRef.current,
          manualManifestDumaiRef.current
        );
        if (payload) {
          lastSavedVersionRef.current = editVersionRef.current;
          postDailySheetKeepalive(payload).catch(() => {});
        }
      }
    };
  }, [buildDailyPayload]);

  // Auto-save sebelum pindah tanggal supaya slot/perubahan tidak pernah hilang
  const handleChangeDate = useCallback(
    async (nextDate: string) => {
      if (!nextDate || nextDate === tanggal) return;
      await flushSave();
      setTanggal(nextDate);
    },
    [tanggal, flushSave, setTanggal]
  );

  // Shortcut Ctrl+S
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving && hasPermission('report.create')) {
          handleSaveAll();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSaveAll, saving, hasPermission]);

  const updateRow = (localId: string, patch: Partial<GridRow>) => {
    markDirty();
    setRows((prev) =>
      prev.map((r) => {
        if (r.localId !== localId) return r;
        const merged: GridRow = { ...r, ...patch };
        // Hitung ulang warna status otomatis bila angka/keterangan berubah & bukan override manual
        if (
          patch.manualColor !== true &&
          (
            'statusReport' in patch ||
            'loketVal' in patch ||
            'manifestVal' in patch ||
            'cctvVal' in patch ||
            'jumlahNumpangTransit' in patch
          )
        ) {
          const p = computeRowPreview(merged);
          merged.warnaStatus = p.autoWarna;
          merged.manualColor = false;
        }
        return merged;
      })
    );
  };

  const openBackupModal = useCallback(
    (row?: GridRow) => {
      const defaultRute = jenisTrayek === 'AKDP' ? 'PKU - DUMAI' : akapRuteOptions[0] || 'PKU - SUKABUMI';
      if (row) {
        const parts = (row.backupArmadaLabel || '').split(' - ');
        setBackupModal({
          targetLocalId: row.localId,
          platNomor: parts[0]?.trim() || '',
          namaBus: parts.slice(1).join(' - ').trim() || 'PARIWISATA',
          namaSopir: row.namaSopir || '',
          jamKeberangkatan: row.jamKeberangkatan || '06.30',
          arahRute: row.arahRute || defaultRute,
        });
      } else {
        setBackupModal({
          targetLocalId: null,
          platNomor: '',
          namaBus: 'PARIWISATA',
          namaSopir: '',
          jamKeberangkatan: '06.30',
          arahRute: defaultRute,
        });
      }
    },
    [jenisTrayek, akapRuteOptions]
  );

  const handleSaveBackupModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!backupModal) return;
    const plat = backupModal.platNomor.trim().toUpperCase();
    if (!plat) {
      toastRef.current.warning('Plat nomor armada backup wajib diisi.');
      return;
    }
    const namaBus = backupModal.namaBus.trim().toUpperCase();
    const label = namaBus ? `${plat} - ${namaBus}` : plat;
    const jam = backupModal.jamKeberangkatan.trim().replace(':', '.') || '06.30';
    const sopir = backupModal.namaSopir.trim();
    const rute = backupModal.arahRute.trim() || (jenisTrayek === 'AKDP' ? 'PKU - DUMAI' : 'PKU - SUKABUMI');

    if (backupModal.targetLocalId) {
      updateRow(backupModal.targetLocalId, {
        armadaId: '',
        isBackupArmada: true,
        backupArmadaLabel: label,
        namaSopir: sopir,
        jamKeberangkatan: jam,
        arahRute: rute,
      });
      toastRef.current.info(`Slot diubah menjadi Armada Backup (${label}). Tersimpan otomatis.`);
    } else {
      setRows((prev) => [
        ...prev,
        {
          localId: makeLocalId(),
          slotUrutan: prev.length + 1,
          armadaId: '',
          isBackupArmada: true,
          backupArmadaLabel: label,
          arahRute: rute,
          namaSopir: sopir,
          jamKeberangkatan: jam,
          loketVal: '',
          manifestVal: '',
          cctvVal: '',
          selisihTanya: '',
          jumlahNumpangTransit: '',
          jumlahAkhirPku: '',
          jumlahAkhirDumai: '',
          statusReport: 'BELUM_DIPERIKSA',
          warnaStatus: 'PUTIH',
          manualColor: false,
          catatan: '',
          sjFiles: [],
          buktiCekFiles: [],
        },
      ]);
      markDirty();
      toastRef.current.info(`Armada Backup (${label}) ditambahkan ke sheet & akan tersimpan otomatis.`);
    }
    setBackupModal(null);
  };

  // Auto-isi Supir Batangan saat pilih armada (tetap bisa diubah manual)
  const handleArmadaChange = (row: GridRow, nextArmadaIdStr: string) => {
    if (nextArmadaIdStr === '__BACKUP__') {
      openBackupModal(row);
      return;
    }
    if (!nextArmadaIdStr) {
      updateRow(row.localId, { armadaId: '', isBackupArmada: false, backupArmadaLabel: '' });
      return;
    }
    const nextArmadaId = Number(nextArmadaIdStr);
    const arm = armadas.find((a) => a.id === nextArmadaId);
    updateRow(row.localId, {
      armadaId: nextArmadaId,
      isBackupArmada: false,
      backupArmadaLabel: '',
      namaSopir: arm?.namaSopir ? arm.namaSopir : row.namaSopir,
    });
  };

  const handleStatusChange = (row: GridRow, nextStatus: StatusReportPenumpang) => {
    updateRow(row.localId, {
      statusReport: nextStatus,
      manualColor: false,
      selisihTanya: '',
      jumlahAkhirPku: '',
      jumlahAkhirDumai: '',
      ...(nextStatus === 'TIDAK_ADA_CCTV' ? { cctvVal: '' } : {}),
      ...(nextStatus !== 'NUMPANG_TRANSIT' ? { jumlahNumpangTransit: '' } : {}),
    });
    if (nextStatus === 'NUMPANG_TRANSIT') {
      // Otomatis buka popup catatan seperti Google Sheets agar operator langsung bisa input rincian kategori
      requestAnimationFrame(() => openNotePopupFor(row.localId));
    } else if (notePopup?.localId === row.localId) {
      setNotePopup(null);
    }
  };

  const handleNoteTextChange = (row: GridRow, text: string) => {
    if (row.statusReport === 'NUMPANG_TRANSIT') {
      const parsedTotal = parseTransitNoteTotal(text);
      updateRow(row.localId, {
        catatan: text,
        ...(parsedTotal !== null ? { jumlahNumpangTransit: String(parsedTotal), selisihTanya: '' } : {}),
      });
    } else {
      updateRow(row.localId, { catatan: text });
    }
  };

  const handleQuickAddCategory = (row: GridRow, category: string) => {
    const lines = row.catatan
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const escaped = category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^(\\d+)\\s+${escaped}$`, 'i');
    let updated = false;
    const nextLines = lines.map((line) => {
      const m = regex.exec(line);
      if (m) {
        updated = true;
        return `${Number(m[1]) + 1} ${category}`;
      }
      return line;
    });
    if (!updated) {
      nextLines.push(`1 ${category}`);
    }
    const nextText = nextLines.join('\n');
    const parsedTotal = parseTransitNoteTotal(nextText);
    updateRow(row.localId, {
      catatan: nextText,
      ...(row.statusReport === 'NUMPANG_TRANSIT' && parsedTotal !== null
        ? { jumlahNumpangTransit: String(parsedTotal), selisihTanya: '' }
        : {}),
    });
    noteTextareaRef.current?.focus();
  };

  const cycleColor = (row: GridRow) => {
    const order: WarnaStatus[] = ['HIJAU', 'KUNING', 'MERAH', 'PUTIH'];
    const next = order[(order.indexOf(row.warnaStatus) + 1) % order.length];
    updateRow(row.localId, { warnaStatus: next, manualColor: true });
  };

  const toggleRute = (row: GridRow) => {
    const nextRute = row.arahRute.startsWith('PKU') ? 'DUMAI - PKU' : 'PKU - DUMAI';
    updateRow(row.localId, {
      arahRute: nextRute,
      jumlahAkhirPku: '',
      jumlahAkhirDumai: '',
    });
  };

  // Drag & Drop + Move Up/Down + Sort by Time
  const moveRow = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= rows.length) return;
    setRows((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next.map((r, i) => ({ ...r, slotUrutan: i + 1 }));
    });
    markDirty();
  };

  const sortRowsByTime = () => {
    setRows((prev) => {
      const sorted = prev.slice().sort((a, b) => {
        const diff = parseTimeToMinutes(a.jamKeberangkatan) - parseTimeToMinutes(b.jamKeberangkatan);
        if (diff !== 0) return diff;
        const aDumai = a.arahRute.toUpperCase().startsWith('DUMAI') ? 1 : 0;
        const bDumai = b.arahRute.toUpperCase().startsWith('DUMAI') ? 1 : 0;
        return aDumai - bDumai;
      });
      return sorted.map((r, i) => ({ ...r, slotUrutan: i + 1 }));
    });
    markDirty();
    toast.info('Baris diurutkan berdasarkan jam keberangkatan & akan tersimpan otomatis.');
  };

  const handleDragStart = (e: React.DragEvent<HTMLTableRowElement>, index: number) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (e: React.DragEvent<HTMLTableRowElement>, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) setDragOverIndex(index);
  };

  const handleDrop = (e: React.DragEvent<HTMLTableRowElement>, dropIndex: number) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== dropIndex) {
      moveRow(dragIndex, dropIndex);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const generate24Slots = () => {
    const ruteA = jenisTrayek === 'AKDP' ? 'PKU - DUMAI' : akapRuteOptions[0] || 'PKU - SUKABUMI';
    const ruteB = jenisTrayek === 'AKDP' ? 'DUMAI - PKU' : akapRuteOptions[1] || 'PKU - BANDUNG';

    const existingKeys = new Set(
      rows.map((r) => `${r.jamKeberangkatan.replace(':', '.').trim()}|${r.arahRute.toUpperCase().trim()}`)
    );

    const makeEmptySlot = (slotUrutan: number, jam: string, arahRute: string): GridRow => ({
      localId: makeLocalId(),
      slotUrutan,
      armadaId: '',
      arahRute,
      namaSopir: '',
      jamKeberangkatan: jam,
      loketVal: '',
      manifestVal: '',
      cctvVal: '',
      selisihTanya: '',
      jumlahNumpangTransit: '',
      jumlahAkhirPku: '',
      jumlahAkhirDumai: '',
      statusReport: 'BELUM_DIPERIKSA',
      warnaStatus: 'PUTIH',
      manualColor: false,
      catatan: '',
      sjFiles: [],
      buktiCekFiles: [],
    });

    const newRows: GridRow[] = [];
    let counter = rows.length;
    for (const jam of DEFAULT_AKDP_TIMES) {
      if (!existingKeys.has(`${jam}|${ruteA.toUpperCase().trim()}`)) {
        newRows.push(makeEmptySlot(++counter, jam, ruteA));
      }
      if (!existingKeys.has(`${jam}|${ruteB.toUpperCase().trim()}`)) {
        newRows.push(makeEmptySlot(++counter, jam, ruteB));
      }
    }

    if (newRows.length === 0) {
      toast.info('Seluruh 24 slot jadwal standar (05.30–20.00 WIB) sudah ada pada tanggal ini. Gunakan "+ Pasangan" atau "+ 1 Baris" untuk menambah jadwal ekstra.');
      return;
    }

    const nextRows = [...rows, ...newRows]
      .sort((a, b) => {
        const diff = parseTimeToMinutes(a.jamKeberangkatan) - parseTimeToMinutes(b.jamKeberangkatan);
        if (diff !== 0) return diff;
        const aDumai = a.arahRute.toUpperCase().startsWith('DUMAI') ? 1 : 0;
        const bDumai = b.arahRute.toUpperCase().startsWith('DUMAI') ? 1 : 0;
        return aDumai - bDumai;
      })
      .map((r, i) => ({ ...r, slotUrutan: i + 1 }));

    rowsRef.current = nextRows;
    setRows(nextRows);
    markDirty();
    // Langsung simpan draft slot ke server agar tidak hilang saat pindah hari / refresh
    saveRowsToServer(nextRows, { silent: true, mode: 'manual' });
    toast.success(`${newRows.length} slot jadwal ditambahkan & tersimpan otomatis sebagai draft.`);
  };

  const addPair = () => {
    const lastJam = rows[rows.length - 1]?.jamKeberangkatan || '06.30';
    const base = rows.length;
    setRows((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        slotUrutan: base + 1,
        armadaId: '',
        arahRute: jenisTrayek === 'AKDP' ? 'PKU - DUMAI' : akapRuteOptions[0] || 'PKU - SUKABUMI',
        namaSopir: '',
        jamKeberangkatan: lastJam,
        loketVal: '',
        manifestVal: '',
        cctvVal: '',
        selisihTanya: '',
        jumlahNumpangTransit: '',
        jumlahAkhirPku: '',
        jumlahAkhirDumai: '',
        statusReport: 'BELUM_DIPERIKSA',
        warnaStatus: 'PUTIH',
        manualColor: false,
        catatan: '',
        sjFiles: [],
        buktiCekFiles: [],
      },
      {
        localId: makeLocalId(),
        slotUrutan: base + 2,
        armadaId: '',
        arahRute: jenisTrayek === 'AKDP' ? 'DUMAI - PKU' : akapRuteOptions[1] || 'PKU - BANDUNG',
        namaSopir: '',
        jamKeberangkatan: lastJam,
        loketVal: '',
        manifestVal: '',
        cctvVal: '',
        selisihTanya: '',
        jumlahNumpangTransit: '',
        jumlahAkhirPku: '',
        jumlahAkhirDumai: '',
        statusReport: 'BELUM_DIPERIKSA',
        warnaStatus: 'PUTIH',
        manualColor: false,
        catatan: '',
        sjFiles: [],
        buktiCekFiles: [],
      },
    ]);
    markDirty();
  };

  const addSingleRow = () => {
    setRows((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        slotUrutan: prev.length + 1,
        armadaId: '',
        arahRute: jenisTrayek === 'AKDP' ? 'PKU - DUMAI' : akapRuteOptions[0] || 'PKU - SUKABUMI',
        namaSopir: '',
        jamKeberangkatan: '06.30',
        loketVal: '',
        manifestVal: '',
        cctvVal: '',
        selisihTanya: '',
        jumlahNumpangTransit: '',
        jumlahAkhirPku: '',
        jumlahAkhirDumai: '',
        statusReport: 'BELUM_DIPERIKSA',
        warnaStatus: 'PUTIH',
        manualColor: false,
        catatan: '',
        sjFiles: [],
        buktiCekFiles: [],
      },
    ]);
    markDirty();
    toast.info('Baris jadwal baru ditambahkan (cth. 06.30). Seret ikon titik ⋮⋮ untuk memindahkan posisi atau klik "Urutkan Jam".');
  };

  const duplicateRow = (row: GridRow, index: number) => {
    const copy: GridRow = {
      ...row,
      localId: makeLocalId(),
      id: undefined,
      pelanggaran: null,
      sjFiles: [],
      buktiCekFiles: [],
    };
    setRows((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next.map((r, i) => ({ ...r, slotUrutan: i + 1 }));
    });
    markDirty();
  };

  const deleteRow = (row: GridRow) => {
    if (row.id) setDeletedIds((prev) => [...prev, row.id!]);
    setRows((prev) => prev.filter((r) => r.localId !== row.localId).map((r, i) => ({ ...r, slotUrutan: i + 1 })));
    markDirty();
  };

  // Handler Dokumen SJ & PDF Bukti Pengecekan per Armada
  const activeDocRow = useMemo(
    () => (docModal ? rows.find((r) => r.localId === docModal.localId) || null : null),
    [docModal, rows]
  );

  const handleOpenDocModal = (row: GridRow, mode: ReportDocMode) => {
    setDocModal({ localId: row.localId, mode });
  };

  const handleEnsureSavedDocReportId = useCallback(async (): Promise<number | null> => {
    if (!activeDocRow) return null;
    if (activeDocRow.id) return activeDocRow.id;
    if (!hasPermission('report.create')) {
      toastRef.current.error('Anda tidak memiliki izin menyimpan baris report baru.');
      return null;
    }
    const savedRows = await saveRowsToServer(rows, { silent: true });
    if (!savedRows) return null;
    const matched =
      savedRows.find(
        (r) =>
          Boolean(r.id) &&
          r.slotUrutan === activeDocRow.slotUrutan &&
          r.jamKeberangkatan === activeDocRow.jamKeberangkatan &&
          r.arahRute === activeDocRow.arahRute
      ) ||
      savedRows.find(
        (r) =>
          Boolean(r.id) &&
          ((activeDocRow.armadaId !== '' && r.armadaId === activeDocRow.armadaId) ||
            (activeDocRow.isBackupArmada && r.backupArmadaLabel === activeDocRow.backupArmadaLabel)) &&
          r.jamKeberangkatan === activeDocRow.jamKeberangkatan
      );
    if (!matched?.id) {
      toastRef.current.error('Baris belum tersimpan. Klik "Simpan Semua" lalu unggah ulang file.');
      return null;
    }
    setDocModal((prev) => (prev ? { ...prev, localId: matched.localId } : prev));
    return matched.id;
  }, [activeDocRow, hasPermission, saveRowsToServer, rows]);

  const handleDocUploaded = useCallback(
    (reportId: number, uploaded: ReportPenumpangAttachment) => {
      const targetLocalId = docModal?.localId;
      const mode = docModal?.mode;
      setRows((prev) =>
        prev.map((r) => {
          if (r.localId !== targetLocalId && r.id !== reportId) return r;
          return mode === 'BUKTI_CEK'
            ? { ...r, buktiCekFiles: [uploaded, ...r.buktiCekFiles] }
            : { ...r, sjFiles: [uploaded, ...r.sjFiles] };
        })
      );
    },
    [docModal]
  );

  const handleDocDeleted = useCallback((detailId: number) => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        sjFiles: r.sjFiles.filter((f) => f.id !== detailId),
        buktiCekFiles: r.buktiCekFiles.filter((f) => f.id !== detailId),
      }))
    );
  }, []);

  // Excel-like Enter / ArrowDown / ArrowUp navigation across cells
  const handleCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colKey: string) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (e.key === 'ArrowUp' && rowIdx === 0) return;
      const targetRow = e.key === 'ArrowUp' ? rowIdx - 1 : rowIdx + 1;
      const selector = `input[data-row="${targetRow}"][data-col="${colKey}"]`;
      const el = tableRef.current?.querySelector<HTMLInputElement>(selector);
      if (el) {
        e.preventDefault();
        el.focus();
        el.select();
      }
    }
  };

  // Live Summary Calculations
  const summary = useMemo(() => {
    let jumlahPkuDumai = 0;
    let jumlahDumaiPku = 0;
    let akhirPku = 0;
    let akhirDumai = 0;
    const anomali = {
      manifestBelumFix: 0,
      tidakAdaSuratJalan: 0,
      tidakAdaKeterangan: 0,
      perjalananOff: 0,
    };

    for (const r of rows) {
      const prev = computeRowPreview(r);
      if (r.statusReport !== 'PERJALANAN_OFF') {
        if (prev.isDumai) {
          jumlahDumaiPku++;
        } else {
          jumlahPkuDumai++;
        }
        akhirPku += prev.pkuNum || 0;
        akhirDumai += prev.dumaiNum || 0;
      }

      if (r.statusReport === 'MANIFEST_BELUM_FIX') anomali.manifestBelumFix++;
      if (r.statusReport === 'TIDAK_ADA_SJ') anomali.tidakAdaSuratJalan++;
      if (r.statusReport === 'TIDAK_ADA_KETERANGAN') anomali.tidakAdaKeterangan++;
      if (r.statusReport === 'PERJALANAN_OFF') anomali.perjalananOff++;
    }

    const manPku = parseNullableNum(manualManifestPku);
    const manDumai = parseNullableNum(manualManifestDumai);

    return {
      jumlahPkuDumai,
      jumlahDumaiPku,
      akhirPku,
      akhirDumai,
      selisihManCctvPku: manPku !== null ? manPku - akhirPku : null,
      selisihManCctvDumai: manDumai !== null ? manDumai - akhirDumai : null,
      anomali,
    };
  }, [rows, manualManifestPku, manualManifestDumai]);

  return (
    <div className="space-y-4">
      <datalist id="tam-driver-suggestions">
        {drivers.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>

      {/* Toolbar Navigasi Tanggal + Legenda Warna */}
      <div className="no-print grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        <Card className="p-0 overflow-hidden xl:col-span-9 flex flex-col justify-between shadow-sm">
          {/* Row 1: Identitas Trayek, Date Picker Segmented & Indikator Status */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-tam-sand/80 bg-gradient-to-r from-tam-canvas/70 via-white to-white">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-tam-brown-900 to-tam-brown-800 px-3 py-1.5 text-[11px] font-extrabold tracking-wide text-tam-gold-light shadow-sm">
                <CalendarDays className="h-3.5 w-3.5" />
                JENIS MOBIL {jenisTrayek}
              </span>

              {/* Sleek Unified Date Navigator */}
              <div className="inline-flex items-center rounded-xl border border-tam-sand bg-white shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleChangeDate(addDays(tanggal, -1))}
                  className="px-2.5 py-1.5 hover:bg-tam-gold-soft/70 text-tam-brown-800 border-r border-tam-sand/70 transition"
                  title="Hari sebelumnya"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div
                  onClick={() => dateInputRef.current?.showPicker?.()}
                  className="relative inline-flex items-center gap-2 px-3.5 py-1.5 bg-tam-gold-soft/70 hover:bg-tam-gold-soft text-tam-brown-900 font-extrabold text-xs cursor-pointer transition select-none"
                  title="Klik untuk memilih tanggal"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-tam-bronze shrink-0" />
                  <span className="whitespace-nowrap">{formatIndoDayHeader(tanggal)}</span>
                  <input
                    ref={dateInputRef}
                    type="date"
                    value={tanggal}
                    onChange={(e) => handleChangeDate(e.target.value)}
                    aria-label="Pilih tanggal"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleChangeDate(addDays(tanggal, 1))}
                  className="px-2.5 py-1.5 hover:bg-tam-gold-soft/70 text-tam-brown-800 border-l border-tam-sand/70 transition"
                  title="Hari berikutnya"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <Button variant="outline" size="sm" onClick={() => handleChangeDate(toInputDate())}>
                Hari Ini
              </Button>
              <Button variant="ghost" size="icon" onClick={() => loadSheet(tanggal)} title="Muat ulang data">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            {/* Live Status Pill */}
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold">
              <span className="rounded-full bg-tam-canvas border border-tam-sand px-2.5 py-1 text-tam-brown-800 tabular-nums">
                {rows.length} baris
              </span>
              {saving ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-tam-gold-soft border border-tam-gold/40 px-2.5 py-1 text-tam-brown-900">
                  <RefreshCw className="h-3 w-3 animate-spin text-tam-bronze" /> Menyimpan otomatis...
                </span>
              ) : dirty ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-300 px-2.5 py-1 text-amber-800">
                  <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" /> Menyimpan... (auto-save)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> Tersimpan otomatis
                </span>
              )}
            </div>
          </div>

          {/* Row 2: Quick Actions & Primary Save CTA */}
          {hasPermission('report.create') && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={generate24Slots}>
                  <Sparkles className="h-3.5 w-3.5 text-tam-bronze" /> 24 Slot Jadwal
                </Button>
                <Button variant="outline" size="sm" onClick={addPair}>
                  <Plus className="h-3.5 w-3.5 text-tam-bronze" /> Pasangan
                </Button>
                <Button variant="outline" size="sm" onClick={addSingleRow}>
                  <Plus className="h-3.5 w-3.5 text-tam-bronze" /> 1 Baris
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openBackupModal()}
                  title="Tambah bus pariwisata / cadangan ke report tanpa menyimpan ke Data Armada"
                  className="border-violet-300 text-violet-800 hover:bg-violet-50"
                >
                  <BusFront className="h-3.5 w-3.5 text-violet-700" /> Armada Backup
                </Button>
                <span className="hidden sm:block h-5 w-px bg-tam-sand mx-0.5" />
                <Button variant="outline" size="sm" onClick={sortRowsByTime} title="Urutkan otomatis sesuai jam keberangkatan">
                  <ArrowUpDown className="h-3.5 w-3.5 text-tam-bronze" /> Urutkan Jam
                </Button>
              </div>

              <Button variant="gold" size="sm" loading={saving} onClick={handleSaveAll} className="shadow-sm px-4">
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Semua</span>
                <kbd className="hidden sm:inline-block rounded bg-tam-brown-900/15 px-1.5 py-0.5 text-[10px] font-mono font-bold text-tam-brown-950">
                  Ctrl+S
                </kbd>
                {dirty && <span className="h-2 w-2 rounded-full bg-red-600 ring-2 ring-white" />}
              </Button>
            </div>
          )}
        </Card>

        {/* Legenda Warna */}
        <Card className="p-0 overflow-hidden xl:col-span-3 flex flex-col shadow-sm">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-center text-tam-gold-light bg-tam-brown-900 px-3 py-1.5">
            Legenda Warna Status
          </div>
          <div className="flex-1 grid grid-cols-1 gap-1 p-2 text-[10px] font-semibold bg-white">
            <div className="flex items-center gap-2 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-900">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate"><strong>HIJAU:</strong> Oke / Numpang / No CCTV sesuai</span>
            </div>
            <div className="flex items-center gap-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-900">
              <span className="h-2.5 w-2.5 rounded-full bg-yellow-400 shrink-0" />
              <span className="truncate"><strong>KUNING:</strong> Manifest Belum Fix / Cek</span>
            </div>
            <div className="flex items-center gap-2 rounded-md bg-red-50 border border-red-200 px-2 py-0.5 text-red-900">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500 shrink-0" />
              <span className="truncate"><strong>MERAH:</strong> No SJ / Tanpa Ket / Pelanggaran</span>
            </div>
            <div className="flex items-center gap-2 rounded-md bg-stone-50 border border-stone-200 px-2 py-0.5 text-stone-700">
              <span className="h-2.5 w-2.5 rounded-full bg-white border border-stone-400 shrink-0" />
              <span className="truncate"><strong>PUTIH:</strong> Belum Dicek / Off</span>
            </div>
          </div>
        </Card>
      </div>

      {/* Tips Ergonomis */}
      <div className="no-print text-[11px] text-tam-muted flex flex-wrap items-center gap-x-4 gap-y-1 px-1">
        <span>💡 <strong>Seret baris:</strong> tarik ikon <strong className="font-mono">⋮⋮</strong> atau tombol ▲▼ untuk memindahkan jadwal sisipan (cth. 06.30) — atau klik <strong>Urutkan Jam</strong>.</span>
        <span>• Pilih <strong>Numpang &amp; Transit</strong> → <strong>popup catatan otomatis muncul</strong> untuk merinci beberapa kategori (cth. <em>1 transit + 1 supir numpang = 2</em>).</span>
        <span>• Segitiga hitam di pojok kanan atas sel <strong>Keterangan</strong> menandakan ada catatan (arahkan kursor untuk melihat, klik untuk mengedit).</span>
      </div>

      {/* Header Khusus Cetak (Bersih — Hanya Data) */}
      <div className="print-only text-center mb-3">
        <div className="text-sm font-extrabold tracking-wide text-black">
          PT. TUNAS ANTARNUSA MUDA (PO TAM)
        </div>
        <div className="text-xs font-bold text-black">
          REPORT PENUMPANG {jenisTrayek} — {formatIndoDayHeader(tanggal)}
        </div>
      </div>

      {/* Spreadsheet Grid Table */}
      <Card className="overflow-hidden border-tam-brown-700/30">
        <div className="overflow-x-auto">
          <table ref={tableRef} className="w-full min-w-[1244px] border-collapse text-xs">
            <thead>
              <tr className="bg-orange-200/90 text-stone-900 font-extrabold text-[11px] uppercase tracking-tight">
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-left min-w-[250px]">
                  Plat Nomor
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[112px]">
                  Rute
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[124px]">
                  Driver
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[90px]">
                  Keberangkatan
                </th>
                <th
                  rowSpan={2}
                  className="border border-stone-400/70 px-1.5 py-1.5 text-center w-[60px]"
                  title="Dokumen File Surat Jalan (PDF / Foto)"
                >
                  SJ
                </th>
                <th colSpan={4} className="border border-stone-400/70 px-2 py-1 text-center">
                  Jumlah Penumpang
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[185px]">
                  Keterangan
                </th>
                <th colSpan={2} className="border border-stone-400/70 px-2 py-1 text-center" title="Jumlah Akhir mengikuti kolom LOKET">
                  Jumlah Akhir (Loket)
                </th>
                <th
                  rowSpan={2}
                  className="border border-stone-400/70 px-1 py-1.5 text-center w-[64px]"
                  title="Upload PDF Bukti Pengecekan per Armada"
                >
                  Bukti Cek
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-1.5 py-1.5 text-center w-[84px] no-print">
                  Aksi
                </th>
              </tr>
              <tr className="bg-orange-100 text-stone-900 font-extrabold text-[10px] uppercase">
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[54px]">Loket</th>
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[60px]">Manifest</th>
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[54px]">CCTV</th>
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[46px]" title="CCTV - Manifest - Jml Transit">?</th>
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[54px]">PKU</th>
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[54px]">Dumai</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={14} className="py-12 text-center text-tam-muted font-medium">
                    Memuat data sheet harian...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-12 text-center space-y-2 bg-white">
                    <div className="text-sm font-bold text-tam-brown-900">
                      Belum ada data Report Penumpang {jenisTrayek} pada {formatIndoDayHeader(tanggal)}
                    </div>
                    <p className="text-xs text-tam-muted">
                      Klik <strong>"+ 24 Slot Jadwal"</strong> untuk langsung membuat template jadwal berpasangan 05.30–20.00 WIB.
                    </p>
                    <div className="pt-2">
                      <Button variant="gold" size="sm" onClick={generate24Slots}>
                        <Sparkles className="h-3.5 w-3.5" /> Generate 24 Slot Jadwal Sekarang
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const prevRow = rows[idx - 1];
                  const isNewTimeGroup =
                    prevRow && prevRow.jamKeberangkatan.replace(':', '.').trim() !== row.jamKeberangkatan.replace(':', '.').trim();
                  const calc = computeRowPreview(row);
                  const ketOpt = KETERANGAN_OPTIONS.find((o) => o.value === row.statusReport) || KETERANGAN_OPTIONS[0];
                  const plateClass = WARNA_PLATE_BG[row.warnaStatus] || WARNA_PLATE_BG.PUTIH;

                  const selectedArmada = row.armadaId ? armadas.find((a) => a.id === Number(row.armadaId)) : undefined;
                  const batangan = selectedArmada?.namaSopir?.trim() || '';
                  const isSubstituteDriver =
                    batangan !== '' &&
                    row.namaSopir.trim() !== '' &&
                    row.namaSopir.trim().toLowerCase() !== batangan.toLowerCase();

                  const isDragTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;
                  const isDragging = dragIndex === idx;

                  return (
                    <React.Fragment key={row.localId}>
                      {/* Baris pemisah abu-abu tegas antar jam keberangkatan (seperti Google Sheets) */}
                      {isNewTimeGroup && (
                        <tr aria-hidden="true" className="bg-stone-300/95 select-none">
                          <td colSpan={14} className="h-2.5 border-y border-stone-400/90 p-0" />
                        </tr>
                      )}
                      <tr
                        draggable
                        onDragStart={(e) => handleDragStart(e, idx)}
                        onDragOver={(e) => handleDragOver(e, idx)}
                        onDrop={(e) => handleDrop(e, idx)}
                        onDragEnd={handleDragEnd}
                        className={`${
                          isDragTarget ? 'border-t-4 border-t-tam-gold bg-tam-gold-soft/40' : ''
                        } ${isDragging ? 'opacity-45' : ''} hover:brightness-[0.98] transition`}
                      >
                      {/* PLAT NOMOR + DRAG HANDLE + ▲▼ + WARNA STATUS */}
                      <td className={`border border-stone-300 px-1 py-1 ${plateClass}`}>
                        <div className="flex items-center gap-1">
                          <span
                            className="cursor-grab active:cursor-grabbing opacity-65 hover:opacity-100 shrink-0 no-print"
                            title="Seret untuk memindahkan posisi baris"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                          <div className="flex flex-col leading-none shrink-0 no-print">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveRow(idx, idx - 1)}
                              className="opacity-65 hover:opacity-100 disabled:opacity-20"
                              title="Geser ke atas"
                            >
                              <ChevronUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === rows.length - 1}
                              onClick={() => moveRow(idx, idx + 1)}
                              className="opacity-65 hover:opacity-100 disabled:opacity-20"
                              title="Geser ke bawah"
                            >
                              <ChevronDown className="h-3 w-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => cycleColor(row)}
                            title="Klik untuk ganti warna status (Hijau / Kuning / Merah / Putih)"
                            className={`no-print h-3.5 w-3.5 rounded-full shrink-0 shadow-sm ${WARNA_DOT[row.warnaStatus]}`}
                          />
                          {row.isBackupArmada ? (
                            <div className="flex items-center gap-1 w-full min-w-0">
                              <span className="shrink-0 rounded bg-violet-700 px-1 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-white">
                                Backup
                              </span>
                              <span
                                className="flex-1 min-w-0 truncate text-[11px] font-bold"
                                title={`${row.backupArmadaLabel} (Armada Backup — tidak tersimpan di Data Armada)`}
                              >
                                {row.backupArmadaLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => openBackupModal(row)}
                                title="Edit info armada backup"
                                className="shrink-0 p-0.5 rounded opacity-75 hover:opacity-100 hover:bg-black/10 no-print"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.localId, {
                                    isBackupArmada: false,
                                    backupArmadaLabel: '',
                                    armadaId: '',
                                  })
                                }
                                title="Ganti kembali ke pilihan armada master"
                                className="shrink-0 p-0.5 rounded opacity-75 hover:opacity-100 hover:bg-black/10 no-print"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <select
                                value={row.armadaId}
                                onChange={(e) => handleArmadaChange(row, e.target.value)}
                                className="no-print w-full bg-transparent text-[11px] font-bold focus:outline-none cursor-pointer truncate"
                              >
                                <option value="" className="bg-white text-stone-500">— Pilih Plat Armada —</option>
                                {tabArmadas.map((a) => (
                                  <option key={a.id} value={a.id} className="bg-white text-stone-900">
                                    {a.platNomor} - {a.namaArmada}
                                  </option>
                                ))}
                                <option value="__BACKUP__" className="bg-violet-50 text-violet-900 font-bold">
                                  + Input Armada Backup / Pariwisata...
                                </option>
                              </select>
                              <span className="print-only text-[8.5px] font-bold leading-tight whitespace-nowrap">
                                {selectedArmada ? `${selectedArmada.platNomor} - ${selectedArmada.namaArmada}` : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* RUTE (1-click toggle untuk AKDP) */}
                      <td className="border border-stone-300 p-1 bg-white">
                        {jenisTrayek === 'AKDP' ? (
                          <button
                            type="button"
                            onClick={() => toggleRute(row)}
                            title="Klik untuk balik arah PKU-DUMAI / DUMAI-PKU"
                            className={`w-full rounded-full px-2 py-1 text-[10px] font-extrabold tracking-tight border transition ${
                              calc.isDumai
                                ? 'bg-emerald-200/80 text-emerald-950 border-emerald-400 hover:bg-emerald-300'
                                : 'bg-sky-200/90 text-sky-950 border-sky-400 hover:bg-sky-300'
                            }`}
                          >
                            {row.arahRute}
                          </button>
                        ) : (
                          <select
                            value={row.arahRute}
                            onChange={(e) => updateRow(row.localId, { arahRute: e.target.value })}
                            className="w-full rounded px-1 py-0.5 text-[10px] font-bold bg-sky-100 text-sky-950 border border-sky-300 focus:outline-none"
                          >
                            {akapRuteOptions.map((r) => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>
                        )}
                      </td>

                      {/* DRIVER (Auto-fill Supir Batangan, 1 baris seragam) */}
                      <td className={`border border-stone-300 p-0.5 align-middle ${isSubstituteDriver ? 'bg-amber-50' : 'bg-white'}`}>
                        <div className="flex items-center gap-0.5 h-7 px-1">
                          <input
                            list="tam-driver-suggestions"
                            data-row={idx}
                            data-col="driver"
                            value={row.namaSopir}
                            onChange={(e) => updateRow(row.localId, { namaSopir: e.target.value })}
                            onKeyDown={(e) => handleCellKeyDown(e, idx, 'driver')}
                            placeholder={batangan || 'Driver'}
                            title={isSubstituteDriver ? `Supir serep — Supir batangan: ${batangan}` : undefined}
                            className={`w-full min-w-0 px-1 py-0.5 text-[11px] font-medium text-center bg-transparent focus:bg-tam-gold-soft/50 focus:outline-none ${isSubstituteDriver ? 'text-amber-900 font-semibold' : ''}`}
                          />
                          {isSubstituteDriver && (
                            <button
                              type="button"
                              onClick={() => updateRow(row.localId, { namaSopir: batangan })}
                              title={`Supir serep · klik untuk kembali ke supir batangan (${batangan})`}
                              className="shrink-0 text-amber-700 hover:text-tam-brown-900 p-0.5 rounded"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* KEBERANGKATAN */}
                      <td className="border border-stone-300 p-0.5 bg-white">
                        <div className="flex items-center justify-center px-1">
                          <input
                            data-row={idx}
                            data-col="jam"
                            value={row.jamKeberangkatan}
                            onChange={(e) => updateRow(row.localId, { jamKeberangkatan: e.target.value })}
                            onKeyDown={(e) => handleCellKeyDown(e, idx, 'jam')}
                            placeholder="06.30"
                            className="w-12 py-1 text-[11px] font-mono text-center bg-transparent focus:bg-tam-gold-soft/50 focus:outline-none"
                          />
                          <span className="text-[10px] text-stone-500">WIB</span>
                        </div>
                      </td>

                      {/* FILE SURAT JALAN (SJ) */}
                      <td className="border border-stone-300 p-0.5 bg-white text-center align-middle">
                        <button
                          type="button"
                          onClick={() => handleOpenDocModal(row, 'SJ')}
                          title={
                            row.sjFiles.length > 0
                              ? `${row.sjFiles.length} file Surat Jalan (klik untuk lihat / tambah)`
                              : 'Unggah file Surat Jalan (PDF / Foto)'
                          }
                          className={`no-print mx-auto inline-flex items-center justify-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold transition ${
                            row.sjFiles.length > 0
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-stone-50 border-stone-300 text-stone-500 hover:border-tam-gold hover:bg-tam-gold-soft/60 hover:text-tam-brown-900'
                          }`}
                        >
                          {row.sjFiles.length > 0 ? (
                            <>
                              <FileCheck2 className="h-3 w-3 shrink-0" />
                              <span>{row.sjFiles.length > 1 ? row.sjFiles.length : 'SJ'}</span>
                            </>
                          ) : (
                            <>
                              <Upload className="h-2.5 w-2.5 shrink-0" />
                              <span>SJ</span>
                            </>
                          )}
                        </button>
                        <span className="print-only text-[8px] font-bold text-stone-800">
                          {row.sjFiles.length > 0
                            ? row.sjFiles.length > 1
                              ? `Ada (${row.sjFiles.length})`
                              : 'Ada'
                            : '—'}
                        </span>
                      </td>

                      {/* LOKET */}
                      <td className="border border-stone-300 p-0.5 bg-white">
                        <input
                          type="number"
                          min={0}
                          data-row={idx}
                          data-col="loket"
                          value={row.loketVal}
                          onChange={(e) =>
                            updateRow(row.localId, {
                              loketVal: e.target.value,
                              jumlahAkhirPku: '',
                              jumlahAkhirDumai: '',
                            })
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, idx, 'loket')}
                          className="w-full py-1 px-1 text-[11px] font-mono font-semibold text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                        />
                      </td>

                      {/* MANIFEST */}
                      <td className="border border-stone-300 p-0.5 bg-white">
                        <input
                          type="number"
                          min={0}
                          data-row={idx}
                          data-col="manifest"
                          value={row.manifestVal}
                          onChange={(e) => updateRow(row.localId, { manifestVal: e.target.value, selisihTanya: '' })}
                          onKeyDown={(e) => handleCellKeyDown(e, idx, 'manifest')}
                          className="w-full py-1 px-1 text-[11px] font-mono font-bold text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                        />
                      </td>

                      {/* CCTV */}
                      <td className="border border-stone-300 p-0.5 bg-white">
                        <input
                          type="number"
                          min={0}
                          data-row={idx}
                          data-col="cctv"
                          value={row.cctvVal}
                          onChange={(e) => updateRow(row.localId, { cctvVal: e.target.value, selisihTanya: '' })}
                          onKeyDown={(e) => handleCellKeyDown(e, idx, 'cctv')}
                          placeholder={row.statusReport === 'TIDAK_ADA_CCTV' ? '—' : ''}
                          className="w-full py-1 px-1 text-[11px] font-mono text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                        />
                      </td>

                      {/* ? (Selisih = CCTV - Manifest - Jml Transit) */}
                      <td
                        className={`border border-stone-300 p-0.5 text-center font-mono text-[11px] font-bold ${
                          calc.tanyaNum !== null && calc.tanyaNum > 0
                            ? 'bg-red-100 text-red-700'
                            : calc.tanyaNum !== null && calc.tanyaNum < 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-stone-50 text-stone-700'
                        }`}
                      >
                        <input
                          data-row={idx}
                          data-col="tanya"
                          value={calc.tanyaDisplay}
                          onChange={(e) => updateRow(row.localId, { selisihTanya: e.target.value })}
                          onKeyDown={(e) => handleCellKeyDown(e, idx, 'tanya')}
                          className="w-full py-1 text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                        />
                      </td>

                      {/* KETERANGAN (Google Sheets-style note triangle & floating popup) */}
                      <td
                        ref={(el) => {
                          ketCellRefs.current[row.localId] = el;
                        }}
                        onMouseEnter={(e) => {
                          if ((row.catatan.trim() !== '' || row.jumlahNumpangTransit.trim() !== '') && notePopup?.localId !== row.localId) {
                            const pos = computePopupPos(e.currentTarget.getBoundingClientRect(), 260, 140);
                            setHoverNote({ localId: row.localId, ...pos });
                          }
                        }}
                        onMouseLeave={() => {
                          setHoverNote((prev) => (prev?.localId === row.localId ? null : prev));
                        }}
                        className={`relative group border px-1.5 py-1 bg-white align-middle ${
                          notePopup?.localId === row.localId
                            ? 'border-blue-600 ring-2 ring-blue-500/40 z-10'
                            : 'border-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-1 h-6">
                          <select
                            value={row.statusReport}
                            onChange={(e) => handleStatusChange(row, e.target.value as StatusReportPenumpang)}
                            className={`no-print w-full h-6 rounded-full border px-2 text-[10px] font-bold text-center cursor-pointer focus:outline-none ${ketOpt.pillClass}`}
                          >
                            {KETERANGAN_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value} className="bg-white text-stone-900 font-medium">
                                {o.label}
                              </option>
                            ))}
                          </select>
                          <span
                            className={`print-only w-full rounded-full border px-1.5 py-0.5 text-[7.5px] font-bold text-center leading-tight whitespace-nowrap ${ketOpt.pillClass}`}
                          >
                            {ketOpt.label}
                          </span>

                          {/* Subtle button on hover for adding/editing note on any row */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openNotePopupFor(row.localId, ketCellRefs.current[row.localId]);
                            }}
                            title={row.catatan.trim() ? 'Lihat / edit catatan' : 'Tambah catatan'}
                            className={`shrink-0 p-0.5 rounded transition no-print ${
                              row.catatan.trim() || row.jumlahNumpangTransit.trim()
                                ? 'text-tam-brown-800 hover:bg-tam-gold-soft opacity-80'
                                : 'text-stone-400 hover:text-tam-brown-900 opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            <StickyNote className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Iconic Google Sheets top-right black corner triangle when cell has a note */}
                        {(row.catatan.trim() !== '' || row.jumlahNumpangTransit.trim() !== '') && (
                          <button
                            type="button"
                            onClick={() => openNotePopupFor(row.localId, ketCellRefs.current[row.localId])}
                            aria-label="Buka catatan sel"
                            title="Klik untuk membuka/mengedit catatan"
                            className={`absolute top-0 right-0 w-0 h-0 border-t-[10px] border-l-[10px] border-l-transparent cursor-pointer ${
                              row.statusReport === 'NUMPANG_TRANSIT' &&
                              calc.cctv !== null &&
                              calc.manifest !== null &&
                              calc.autoTanya !== 0
                                ? 'border-t-red-600'
                                : 'border-t-stone-900'
                            }`}
                          />
                        )}
                      </td>

                      {/* JUMLAH AKHIR PKU (ikut LOKET) */}
                      <td className={`border border-stone-300 p-0.5 text-center font-mono font-bold ${!calc.isDumai ? 'bg-white' : 'bg-stone-200/70'}`}>
                        {!calc.isDumai ? (
                          <input
                            type="number"
                            min={0}
                            data-row={idx}
                            data-col="pku"
                            value={row.jumlahAkhirPku !== '' ? row.jumlahAkhirPku : (calc.pkuNum ?? '')}
                            onChange={(e) => updateRow(row.localId, { jumlahAkhirPku: e.target.value })}
                            onKeyDown={(e) => handleCellKeyDown(e, idx, 'pku')}
                            className="w-full py-1 text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                          />
                        ) : (
                          <span className="text-stone-400 text-[10px]">—</span>
                        )}
                      </td>

                      {/* JUMLAH AKHIR DUMAI (ikut LOKET) */}
                      <td className={`border border-stone-300 p-0.5 text-center font-mono font-bold ${calc.isDumai ? 'bg-white' : 'bg-stone-200/70'}`}>
                        {calc.isDumai ? (
                          <input
                            type="number"
                            min={0}
                            data-row={idx}
                            data-col="dumai"
                            value={row.jumlahAkhirDumai !== '' ? row.jumlahAkhirDumai : (calc.dumaiNum ?? '')}
                            onChange={(e) => updateRow(row.localId, { jumlahAkhirDumai: e.target.value })}
                            onKeyDown={(e) => handleCellKeyDown(e, idx, 'dumai')}
                            className="w-full py-1 text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                          />
                        ) : (
                          <span className="text-stone-400 text-[10px]">—</span>
                        )}
                      </td>

                      {/* BUKTI CEK (PDF per armada) */}
                      <td className="border border-stone-300 p-0.5 bg-white text-center align-middle">
                        <button
                          type="button"
                          onClick={() => handleOpenDocModal(row, 'BUKTI_CEK')}
                          title={
                            row.buktiCekFiles.length > 0
                              ? `${row.buktiCekFiles.length} PDF bukti pengecekan (klik untuk lihat / tambah)`
                              : 'Unggah PDF bukti pengecekan armada'
                          }
                          className={`no-print mx-auto inline-flex items-center justify-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold transition ${
                            row.buktiCekFiles.length > 0
                              ? 'bg-rose-50 border-rose-400 text-rose-800 hover:bg-rose-100'
                              : 'bg-stone-50 border-stone-300 text-stone-500 hover:border-rose-400 hover:bg-rose-50/70 hover:text-rose-800'
                          }`}
                        >
                          {row.buktiCekFiles.length > 0 ? (
                            <>
                              <FileText className="h-3 w-3 shrink-0" />
                              <span>{row.buktiCekFiles.length > 1 ? `PDF (${row.buktiCekFiles.length})` : 'PDF'}</span>
                            </>
                          ) : (
                            <>
                              <Upload className="h-2.5 w-2.5 shrink-0" />
                              <span>PDF</span>
                            </>
                          )}
                        </button>
                        <span className="print-only text-[8px] font-bold text-stone-800">
                          {row.buktiCekFiles.length > 0
                            ? row.buktiCekFiles.length > 1
                              ? `PDF (${row.buktiCekFiles.length})`
                              : 'PDF'
                            : '—'}
                        </span>
                      </td>

                      {/* AKSI */}
                      <td className="border border-stone-300 px-1 py-0.5 text-center bg-white no-print">
                        <div className="inline-flex items-center gap-0.5">
                          {row.id && hasPermission('report.escalate') && (
                            row.pelanggaran ? (
                              <span title={`Sudah dieskalasi: ${row.pelanggaran.nomorLaporan}`} className="p-1 text-emerald-600">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </span>
                            ) : row.isBackupArmada ? (
                              <span
                                title="Armada backup tidak terdaftar di Master Armada — catat pelanggaran manual di menu Rekap Pelanggaran"
                                className="p-1 text-stone-300 cursor-not-allowed"
                              >
                                <ShieldAlert className="h-3.5 w-3.5" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  const arm = armadas.find((a) => a.id === Number(row.armadaId));
                                  if (!arm) return;
                                  onEscalate({
                                    id: row.id!,
                                    nomorReport: `DS-${tanggal}`,
                                    jenisTrayek,
                                    tanggalPerjalanan: tanggal,
                                    jamKeberangkatan: row.jamKeberangkatan,
                                    armadaId: arm.id,
                                    trayekId: arm.trayekId,
                                    namaSopir: row.namaSopir,
                                    picMonitoringNama: '',
                                    totalLoket: parseNullableNum(row.loketVal) || 0,
                                    totalManifest: parseNullableNum(row.manifestVal) || 0,
                                    totalCctv: parseNullableNum(row.cctvVal) || 0,
                                    selisihCctvManifest: calc.autoTanya ?? 0,
                                    selisihManifestLoket: 0,
                                    selisihCctvLoket: 0,
                                    tingkatAnomali: 'INDIKASI_PELANGGARAN',
                                    statusReport: row.statusReport,
                                    isFinal: false,
                                    armada: arm,
                                    trayek: arm.trayek,
                                    titiks: [],
                                  });
                                }}
                                title="Buat Rekap Pelanggaran"
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <ShieldAlert className="h-3.5 w-3.5" />
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => duplicateRow(row, idx)}
                            title="Duplikat baris"
                            className="p-1 text-tam-bronze hover:bg-tam-gold-soft rounded"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRow(row)}
                            title="Hapus baris"
                            className="p-1 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    </React.Fragment>
                  );
                })
              )}
            </tbody>

            {/* Footer Totals */}
            {rows.length > 0 && (
              <tfoot>
                <tr className="font-extrabold text-xs">
                  <td className="border border-stone-400 bg-sky-200 px-2 py-1.5 text-sky-950">
                    JUMLAH DATA PKU - DUMAI
                  </td>
                  <td className="border border-stone-400 bg-red-600 text-white text-center font-mono text-sm">
                    {summary.jumlahPkuDumai}
                  </td>
                  <td colSpan={8} className="border border-stone-400 bg-red-600 text-white text-right px-3 uppercase text-[10px]">
                    Total Jumlah Akhir (Data Loket)
                  </td>
                  <td className="border border-stone-400 bg-red-600 text-white text-center font-mono text-sm">
                    {summary.akhirPku}
                  </td>
                  <td className="border border-stone-400 bg-red-600 text-white text-center font-mono text-sm">
                    {summary.akhirDumai}
                  </td>
                  <td className="border border-stone-400 bg-stone-100" />
                  <td className="border border-stone-400 bg-stone-100 no-print" />
                </tr>
                <tr className="font-extrabold text-xs">
                  <td className="border border-stone-400 bg-emerald-200 px-2 py-1.5 text-emerald-950">
                    JUMLAH DATA DUMAI - PKU
                  </td>
                  <td className="border border-stone-400 bg-red-600 text-white text-center font-mono text-sm">
                    {summary.jumlahDumaiPku}
                  </td>
                  <td colSpan={8} className="border border-stone-400 bg-red-600 text-white text-right px-3 uppercase text-[10px]">
                    Selisih Manifest (Rongrit) Dengan Jumlah Akhir (Loket)
                  </td>
                  <td
                    className={`border border-stone-400 text-center font-mono text-sm ${
                      summary.selisihManCctvPku !== null && summary.selisihManCctvPku !== 0
                        ? 'bg-yellow-300 text-red-900'
                        : 'bg-red-600 text-white'
                    }`}
                  >
                    {summary.selisihManCctvPku !== null ? summary.selisihManCctvPku : '—'}
                  </td>
                  <td
                    className={`border border-stone-400 text-center font-mono text-sm ${
                      summary.selisihManCctvDumai !== null && summary.selisihManCctvDumai !== 0
                        ? 'bg-yellow-300 text-red-900'
                        : 'bg-red-600 text-white'
                    }`}
                  >
                    {summary.selisihManCctvDumai !== null ? summary.selisihManCctvDumai : '—'}
                  </td>
                  <td className="border border-stone-400 bg-stone-100" />
                  <td className="border border-stone-400 bg-stone-100 no-print" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>

      {/* Bottom Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Ringkasan Anomali / Status (hanya 4 baris utama) */}
        <Card className="p-0 overflow-hidden lg:col-span-7">
          <div className="bg-orange-200/90 px-3 py-1.5 text-xs font-extrabold uppercase text-stone-900 border-b border-stone-300">
            Ringkasan Keterangan Harian
          </div>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-tam-sand/70">
              {[
                { label: 'MANIFEST BELUM FIX', val: summary.anomali.manifestBelumFix },
                { label: 'TIDAK ADA SURAT JALAN', val: summary.anomali.tidakAdaSuratJalan },
                { label: 'TIDAK ADA KETERANGAN', val: summary.anomali.tidakAdaKeterangan },
                { label: 'PERJALANAN OFF (MATI)', val: summary.anomali.perjalananOff },
              ].map((s) => (
                <tr key={s.label}>
                  <td className="px-3 py-2 font-bold bg-orange-100/70 text-stone-900">{s.label}</td>
                  <td className={`px-3 py-2 text-center font-mono font-extrabold w-20 ${s.val > 0 ? 'bg-amber-100 text-red-700' : 'text-stone-700'}`}>
                    {s.val}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {/* Kartu Manifest PKU & Manifest Dumai (Input Manual dari Rongrit) */}
        <Card className="p-4 lg:col-span-5 flex flex-col justify-center gap-3">
          <div className="grid grid-cols-2 gap-2.5 text-center">
            <div className="rounded-xl overflow-hidden border border-stone-300">
              <div className="bg-orange-200/90 text-[10px] font-extrabold py-1 text-stone-900">MANIFEST PKU</div>
              <input
                type="number"
                min={0}
                value={manualManifestPku}
                onChange={(e) => {
                  setManualManifestPku(e.target.value);
                  markDirty();
                }}
                placeholder="0"
                title="Input manual total Manifest PKU dari Rongrit"
                className="w-full bg-emerald-800 text-white placeholder:text-emerald-300/60 text-2xl font-extrabold font-mono py-3 text-center focus:outline-none focus:ring-2 focus:ring-inset focus:ring-tam-gold"
              />
            </div>
            <div className="rounded-xl overflow-hidden border border-stone-300">
              <div className="bg-orange-200/90 text-[10px] font-extrabold py-1 text-stone-900">MANIFEST DUMAI</div>
              <input
                type="number"
                min={0}
                value={manualManifestDumai}
                onChange={(e) => {
                  setManualManifestDumai(e.target.value);
                  markDirty();
                }}
                placeholder="0"
                title="Input manual total Manifest Dumai dari Rongrit"
                className="w-full bg-emerald-800 text-white placeholder:text-emerald-300/60 text-2xl font-extrabold font-mono py-3 text-center focus:outline-none focus:ring-2 focus:ring-inset focus:ring-tam-gold"
              />
            </div>
          </div>
          <div className="text-[11px] text-center text-tam-muted space-y-0.5">
            <div className="no-print text-[10px] italic">Input manual dari Rongrit (tersimpan otomatis)</div>
            <div>
              Selisih Manifest (Rongrit) vs Akhir (Loket):{' '}
              <strong className={summary.selisihManCctvPku !== null && summary.selisihManCctvPku !== 0 ? 'text-red-700' : 'text-emerald-700'}>
                PKU: {summary.selisihManCctvPku !== null ? summary.selisihManCctvPku : '—'}
              </strong>
              {' • '}
              <strong className={summary.selisihManCctvDumai !== null && summary.selisihManCctvDumai !== 0 ? 'text-red-700' : 'text-emerald-700'}>
                DUMAI: {summary.selisihManCctvDumai !== null ? summary.selisihManCctvDumai : '—'}
              </strong>
            </div>
          </div>
        </Card>
      </div>

      {/* Hover Preview Card (Google Sheets-style) */}
      {hoverNote && (() => {
        const hRow = rows.find((r) => r.localId === hoverNote.localId);
        if (!hRow) return null;
        const hCalc = computeRowPreview(hRow);
        return createPortal(
          <div
            style={{ top: hoverNote.top, left: hoverNote.left }}
            className="tam-pop-enter fixed z-[70] pointer-events-none w-64 rounded-lg border border-stone-300 bg-white shadow-xl p-3 text-xs space-y-1.5"
          >
            <div className="whitespace-pre-wrap text-stone-800 leading-relaxed font-medium">
              {hRow.catatan || `${hRow.jumlahNumpangTransit} transit`}
            </div>
            {hRow.statusReport === 'NUMPANG_TRANSIT' && (
              <div className="pt-1.5 border-t border-stone-200 flex items-center justify-between text-[10px] font-bold">
                <span className="text-blue-800">Total: {hCalc.transitCount} numpang/transit</span>
                {hCalc.cctv !== null && hCalc.manifest !== null && (
                  <span className={hCalc.autoTanya === 0 ? 'text-emerald-700' : 'text-red-600'}>
                    {hCalc.autoTanya === 0
                      ? '✓ Sinkron CCTV'
                      : `Selisih ${hCalc.autoTanya && hCalc.autoTanya > 0 ? `+${hCalc.autoTanya}` : hCalc.autoTanya}`}
                  </span>
                )}
              </div>
            )}
          </div>,
          document.body
        );
      })()}

      {/* Auto-Open Floating Cell Note Editor Popup */}
      {notePopup && (() => {
        const aRow = rows.find((r) => r.localId === notePopup.localId);
        if (!aRow) return null;
        const aCalc = computeRowPreview(aRow);
        const aArm = aRow.armadaId ? armadas.find((a) => a.id === Number(aRow.armadaId)) : undefined;
        const isTransit = aRow.statusReport === 'NUMPANG_TRANSIT';
        return createPortal(
          <div
            ref={notePopupRef}
            style={{ top: notePopup.top, left: notePopup.left }}
            className="tam-pop-enter fixed z-[75] w-80 rounded-xl border border-stone-300 bg-white shadow-2xl overflow-hidden text-xs"
          >
            <div className="flex items-center justify-between gap-2 bg-tam-brown-900 text-tam-gold-light px-3 py-2">
              <div className="min-w-0">
                <div className="font-bold truncate">
                  {aRow.isBackupArmada
                    ? `${aRow.backupArmadaLabel} · ${aRow.jamKeberangkatan}`
                    : aArm
                    ? `${aArm.platNomor} · ${aRow.jamKeberangkatan}`
                    : `Catatan Baris (${aRow.jamKeberangkatan})`}
                </div>
                <div className="text-[10px] text-tam-gold-light/80">
                  {isTransit ? 'Rincian Numpang & Transit' : 'Catatan Keterangan'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotePopup(null)}
                className="p-1 rounded hover:bg-white/10 text-white"
                aria-label="Tutup popup catatan"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="p-3 space-y-2.5">
              <textarea
                ref={noteTextareaRef}
                rows={3}
                value={aRow.catatan}
                onChange={(e) => handleNoteTextChange(aRow, e.target.value)}
                placeholder={'Contoh:\n1 transit\n1 supir numpang'}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-800 leading-relaxed focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-y"
              />

              {isTransit && (
                <>
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold uppercase text-stone-500">Tambah Cepat Kategori:</div>
                    <div className="flex flex-wrap gap-1">
                      {TRANSIT_QUICK_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleQuickAddCategory(aRow, cat)}
                          className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-900 hover:bg-blue-100 transition"
                        >
                          +1 {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 border border-stone-200 px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-stone-700">Total Numpang / Transit</span>
                    <input
                      type="number"
                      min={0}
                      value={aRow.jumlahNumpangTransit}
                      onChange={(e) =>
                        updateRow(aRow.localId, {
                          jumlahNumpangTransit: e.target.value,
                          selisihTanya: '',
                        })
                      }
                      className="w-16 rounded border border-blue-300 bg-white px-2 py-0.5 text-xs font-mono font-extrabold text-center text-blue-950 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  {aCalc.cctv !== null && aCalc.manifest !== null && (
                    <div
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-center border ${
                        aCalc.autoTanya === 0
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {aCalc.autoTanya === 0
                        ? `✓ Sinkron CCTV (Man ${aCalc.manifest} + Nmp ${aCalc.transitCount} = CCTV ${aCalc.cctv})`
                        : `Selisih ${aCalc.autoTanya && aCalc.autoTanya > 0 ? `+${aCalc.autoTanya}` : aCalc.autoTanya} dg CCTV (${aCalc.manifest}+${aCalc.transitCount} vs ${aCalc.cctv})`}
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center justify-between pt-1.5 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => {
                    updateRow(aRow.localId, {
                      catatan: '',
                      ...(isTransit ? { jumlahNumpangTransit: '', selisihTanya: '' } : {}),
                    });
                  }}
                  className="text-[11px] font-semibold text-red-600 hover:underline"
                >
                  Hapus Catatan
                </button>
                <Button variant="primary" size="sm" onClick={() => setNotePopup(null)}>
                  Selesai
                </Button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Modal Tambah / Edit Armada Backup (Pariwisata / Cadangan) */}
      <Modal
        open={Boolean(backupModal)}
        onClose={() => setBackupModal(null)}
        title={backupModal?.targetLocalId ? 'Edit Armada Backup' : 'Tambah Armada Backup (Pariwisata)'}
        subtitle="Hanya masuk ke Report Penumpang & Laporan Okupansi — TIDAK tersimpan di Master Data Armada."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setBackupModal(null)}>
              Batal
            </Button>
            <Button variant="gold" type="submit" form="form-armada-backup">
              {backupModal?.targetLocalId ? 'Terapkan Perubahan' : 'Tambahkan ke Sheet'}
            </Button>
          </>
        }
      >
        {backupModal && (
          <form id="form-armada-backup" onSubmit={handleSaveBackupModal} className="space-y-3.5">
            <div className="rounded-lg border border-violet-200 bg-violet-50/80 px-3 py-2 text-[11px] text-violet-900">
              Gunakan fitur ini untuk bus pariwisata atau armada cadangan yang beroperasi sementara pada {jenisTrayek}.
              Data ini akan tetap ikut dihitung pada Laporan Okupansi dan Dashboard.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="tam-label">Plat Nomor *</label>
                <input
                  className="tam-input"
                  placeholder="BM 7123 XX"
                  value={backupModal.platNomor}
                  onChange={(e) => setBackupModal({ ...backupModal, platNomor: e.target.value })}
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="tam-label">Label / Nama Bus</label>
                <input
                  className="tam-input"
                  placeholder="PARIWISATA"
                  value={backupModal.namaBus}
                  onChange={(e) => setBackupModal({ ...backupModal, namaBus: e.target.value })}
                />
              </div>
              <div>
                <label className="tam-label">Nama Sopir</label>
                <input
                  className="tam-input"
                  list="tam-driver-suggestions"
                  placeholder="Nama supir bertugas"
                  value={backupModal.namaSopir}
                  onChange={(e) => setBackupModal({ ...backupModal, namaSopir: e.target.value })}
                />
              </div>
              <div>
                <label className="tam-label">Jam Keberangkatan</label>
                <input
                  className="tam-input"
                  placeholder="06.30"
                  value={backupModal.jamKeberangkatan}
                  onChange={(e) => setBackupModal({ ...backupModal, jamKeberangkatan: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-tam-brown-900 mb-1">Arah / Rute</label>
              <select
                value={backupModal.arahRute}
                onChange={(e) => setBackupModal({ ...backupModal, arahRute: e.target.value })}
                className="w-full rounded-lg border border-tam-sand bg-white px-3 py-2 text-sm focus:border-tam-gold focus:outline-none focus:ring-2 focus:ring-tam-gold/25"
              >
                {jenisTrayek === 'AKDP' ? (
                  <>
                    <option value="PKU - DUMAI">PKU - DUMAI</option>
                    <option value="DUMAI - PKU">DUMAI - PKU</option>
                  </>
                ) : (
                  akapRuteOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))
                )}
              </select>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Dokumen File Surat Jalan (SJ) & PDF Bukti Pengecekan */}
      <ReportDocModal
        open={Boolean(docModal && activeDocRow)}
        onClose={() => setDocModal(null)}
        mode={docModal?.mode || 'SJ'}
        subtitle={
          activeDocRow
            ? `${
                activeDocRow.isBackupArmada
                  ? activeDocRow.backupArmadaLabel || 'Armada Backup'
                  : (() => {
                      const arm = activeDocRow.armadaId
                        ? armadas.find((a) => a.id === Number(activeDocRow.armadaId))
                        : undefined;
                      return arm ? `${arm.platNomor} - ${arm.namaArmada}` : 'Armada belum dipilih';
                    })()
              } · ${activeDocRow.arahRute} · ${activeDocRow.jamKeberangkatan} WIB · ${formatIndoDayHeader(tanggal)}`
            : ''
        }
        reportId={activeDocRow?.id}
        hasArmada={Boolean(
          activeDocRow &&
            (activeDocRow.armadaId !== '' ||
              (activeDocRow.isBackupArmada && (activeDocRow.backupArmadaLabel || '').trim() !== ''))
        )}
        files={
          activeDocRow
            ? docModal?.mode === 'BUKTI_CEK'
              ? activeDocRow.buktiCekFiles
              : activeDocRow.sjFiles
            : []
        }
        canEdit={hasPermission('report.update')}
        onEnsureSavedReportId={handleEnsureSavedDocReportId}
        onUploaded={handleDocUploaded}
        onDeleted={handleDocDeleted}
      />
    </div>
  );
});
ReportPenumpangDailyGrid.displayName = 'ReportPenumpangDailyGrid';
