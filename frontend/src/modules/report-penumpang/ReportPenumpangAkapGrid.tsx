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
  ArrowRight,
  BookOpen,
  Upload,
  FileText,
} from 'lucide-react';
import { api, getApiError } from '@/services/api';
import {
  Armada,
  KatalogKelas,
  ReportPenumpang,
  ReportPenumpangAttachment,
  StatusReportPenumpang,
} from '@/types';
import { Button, Card, Modal } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import { toInputDate } from '@/utils/format';
import { ReportDocModal } from './ReportDocModal';
import {
  postDailySheetKeepalive,
  ReportGridHandle,
  toPayloadNonNegInt,
  toPayloadSignedInt,
} from './autoSaveUtils';
import {
  AKAP_CHECKPOINT_LEGEND,
  AKAP_SERI_SECTIONS,
  AkapSeriSectionConfig,
  buildAkapSeriSections,
  findDirectionConfig,
  findSectionForRoute,
  getCheckpointMeta,
  normalizeSeriCode,
} from './akapConfig';

type WarnaStatus = 'HIJAU' | 'KUNING' | 'MERAH' | 'PUTIH';

interface AkapGridRow {
  localId: string;
  id?: number | null;
  slotUrutan: number;
  seriGroupId: string;
  seriKode: string;
  armadaId: number | '';
  isBackupArmada?: boolean;
  backupArmadaLabel?: string;
  arahRute: string;
  namaSopir: string;
  jamKeberangkatan: string;
  manifestVal: string;
  checkpointVals: string[]; // always length 6
  selisihTanya: string;
  jumlahNumpangTransit: string;
  jumlahAkhir: string;
  statusReport: StatusReportPenumpang;
  warnaStatus: WarnaStatus;
  manualColor: boolean;
  catatan: string;
  buktiCekFiles: ReportPenumpangAttachment[];
  pelanggaran?: { id: number; nomorLaporan: string; status: string } | null;
}

const KETERANGAN_OPTIONS: {
  value: StatusReportPenumpang;
  label: string;
  pillClass: string;
}[] = [
  { value: 'BELUM_DIPERIKSA', label: '— Kosong —', pillClass: 'bg-white text-stone-500 border-stone-200' },
  { value: 'OKE', label: 'Oke', pillClass: 'bg-emerald-700 text-white border-emerald-800' },
  { value: 'MANIFEST_BELUM_FIX', label: 'Manifest Belum Fix', pillClass: 'bg-amber-200 text-amber-950 border-amber-400' },
  { value: 'TIDAK_ADA_KETERANGAN', label: 'Tanpa Keterangan', pillClass: 'bg-slate-600 text-white border-slate-700' },
  { value: 'NUMPANG_TRANSIT', label: 'Numpang & Transit', pillClass: 'bg-blue-700 text-white border-blue-800' },
  { value: 'TIDAK_ADA_CCTV', label: 'Tidak Ada CCTV', pillClass: 'bg-amber-950 text-amber-50 border-amber-900' },
  { value: 'TIDAK_ADA_SJ', label: 'Tidak Ada SJ', pillClass: 'bg-orange-600 text-white border-orange-700' },
  { value: 'PERJALANAN_OFF', label: 'Off', pillClass: 'bg-stone-500 text-white border-stone-600' },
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

const TRANSIT_QUICK_CATEGORIES = [
  'transit',
  'supir numpang',
  'crew numpang',
  'karyawan',
  'anak/bayi',
];

function parseNullableNum(v: string): number | null {
  const trimmed = v.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.floor(n));
}

function parseTransitNoteTotal(text: string): number | null {
  const matches = text.match(/^\s*(\d+)\b/gm);
  if (!matches || matches.length === 0) return null;
  return matches.reduce((sum, m) => sum + Number(m.trim()), 0);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatIndoDayHeader(dateStr: string): string {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const days = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
  return `${days[dt.getUTCDay()]}, ${d}/${m}/${y}`;
}

function computePopupPos(rect: DOMRect, popupW = 320, popupH = 300) {
  const margin = 12;
  let left = rect.right + 6;
  if (left + popupW > window.innerWidth - margin) {
    left = Math.max(margin, rect.left - popupW - 6);
  }
  let top = rect.top;
  if (top + popupH > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - popupH - margin);
  }
  return { top, left };
}

function computeAkapAutoWarna(
  statusReport: StatusReportPenumpang,
  manifest: number | null,
  effectiveDiff: number | null
): WarnaStatus {
  if (statusReport === 'PERJALANAN_OFF' || statusReport === 'BELUM_DIPERIKSA') return 'PUTIH';
  if (
    statusReport === 'TIDAK_ADA_SJ' ||
    statusReport === 'TIDAK_ADA_KETERANGAN' ||
    statusReport === 'ADA_PELANGGARAN'
  ) {
    return 'MERAH';
  }
  if (
    statusReport === 'MANIFEST_BELUM_FIX' ||
    statusReport === 'PERLU_INVESTIGASI' ||
    statusReport === 'SEDANG_DIPERIKSA'
  ) {
    return 'KUNING';
  }
  if (statusReport === 'TIDAK_ADA_CCTV') return manifest !== null ? 'HIJAU' : 'KUNING';
  if (effectiveDiff !== null && effectiveDiff > 0) return 'MERAH';
  if (effectiveDiff !== null && effectiveDiff < 0) return 'KUNING';
  if (statusReport === 'OKE' || statusReport === 'SELESAI' || statusReport === 'NUMPANG_TRANSIT') {
    return 'HIJAU';
  }
  return 'PUTIH';
}

function computeAkapPreview(r: AkapGridRow) {
  const manifest = parseNullableNum(r.manifestVal);
  const transitCount = r.statusReport === 'NUMPANG_TRANSIT' ? parseNullableNum(r.jumlahNumpangTransit) ?? 0 : 0;
  const filledCheckpoints =
    r.statusReport === 'TIDAK_ADA_CCTV'
      ? []
      : r.checkpointVals.map(parseNullableNum).filter((v): v is number => v !== null);
  const maxCctv = filledCheckpoints.length > 0 ? Math.max(...filledCheckpoints) : null;
  const autoTanya = maxCctv !== null && manifest !== null ? maxCctv - manifest - transitCount : null;
  const autoAkhir = r.statusReport === 'PERJALANAN_OFF' ? null : (manifest ?? maxCctv ?? null);
  const akhirNum = r.statusReport === 'PERJALANAN_OFF' ? null : (parseNullableNum(r.jumlahAkhir) ?? autoAkhir);

  return {
    manifest,
    transitCount,
    maxCctv,
    autoTanya,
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
    akhirNum,
    autoWarna: computeAkapAutoWarna(r.statusReport, manifest, autoTanya),
  };
}

function makeLocalId() {
  return `akap-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSixVals(raw?: (string | number | null | undefined)[]): string[] {
  const arr = Array.from({ length: 6 }, (_, i) => {
    const v = raw?.[i];
    return v !== null && v !== undefined && String(v).trim() !== '' ? String(v) : '';
  });
  return arr;
}

function toAkapGridRow(
  r: ReportPenumpang,
  idx: number,
  sections: AkapSeriSectionConfig[] = AKAP_SERI_SECTIONS
): AkapGridRow {
  const arahRute = r.arahRute || r.trayek?.kodeTrayek?.replace('-', ' - ') || 'BANDUNG - PKU';
  const seriHint = r.katalogKelas?.kodeSeri || null;
  const section = findSectionForRoute(arahRute, sections, seriHint);
  const dirConfig = findDirectionConfig(arahRute, sections, seriHint);
  const sortedTitiks = (r.titiks || []).slice().sort((a, b) => a.urutan - b.urutan);

  let checkpointVals = Array(6).fill('');
  if (r.statusReport !== 'TIDAK_ADA_CCTV') {
    if (sortedTitiks.length >= 2) {
      checkpointVals = dirConfig.checkpoints.map((kode, i) => {
        const match =
          sortedTitiks.find((t) => (t.kodeTitik || '').toUpperCase() === kode.toUpperCase()) ||
          sortedTitiks[i];
        return match && match.jumlahCctv !== null && match.jumlahCctv !== undefined
          ? String(match.jumlahCctv)
          : '';
      });
    } else if (r.cctvVal !== null && r.cctvVal !== undefined) {
      checkpointVals = Array(6).fill(String(r.cctvVal));
    }
  }

  return {
    localId: `db-${r.id}`,
    id: r.id,
    slotUrutan: r.slotUrutan ?? idx + 1,
    seriGroupId: section.id,
    seriKode: r.katalogKelas?.kodeSeri || section.seriKode,
    armadaId: r.armadaId ?? '',
    isBackupArmada: Boolean(r.isBackupArmada),
    backupArmadaLabel: r.backupArmadaLabel || '',
    arahRute: dirConfig.arahRute,
    namaSopir: r.namaSopir || '',
    jamKeberangkatan: (r.jamKeberangkatan || '').replace(':', '.').replace(/\s*WIB/i, ''),
    manifestVal: r.manifestVal !== null && r.manifestVal !== undefined ? String(r.manifestVal) : '',
    checkpointVals,
    selisihTanya:
      r.statusReport === 'TIDAK_ADA_CCTV'
        ? ''
        : r.selisihTanya !== null && r.selisihTanya !== undefined
        ? String(r.selisihTanya)
        : '',
    jumlahNumpangTransit:
      r.jumlahNumpangTransit !== null && r.jumlahNumpangTransit !== undefined
        ? String(r.jumlahNumpangTransit)
        : '',
    jumlahAkhir:
      r.jumlahAkhirPku !== null && r.jumlahAkhirPku !== undefined
        ? String(r.jumlahAkhirPku)
        : r.manifestVal !== null && r.manifestVal !== undefined
        ? String(r.manifestVal)
        : '',
    statusReport: r.statusReport,
    warnaStatus: (r.warnaStatus as WarnaStatus) || 'PUTIH',
    manualColor: true,
    catatan: r.catatan || '',
    buktiCekFiles: (r.details || []).filter((d) => d.tipe === 'BUKTI_CEK'),
    pelanggaran: r.pelanggaran ?? null,
  };
}

interface DraftAkapPayload {
  localId?: string;
  slotUrutan?: number;
  seriGroupId?: string | null;
  seriKode?: string | null;
  arahRute?: string;
  namaSopir?: string;
  jamKeberangkatan?: string;
  manifestVal?: string | number | null;
  checkpoints?: { urutan: number; kodeTitik: string; namaTitik: string; jumlahCctv?: string | number | null }[];
  selisihTanya?: string | number | null;
  jumlahNumpangTransit?: string | number | null;
  jumlahAkhir?: string | number | null;
  statusReport?: string;
  warnaStatus?: WarnaStatus;
  manualColor?: boolean;
  catatan?: string | null;
}

function hydrateDraftRow(
  d: DraftAkapPayload,
  fallbackOrder: number,
  sections: AkapSeriSectionConfig[] = AKAP_SERI_SECTIONS
): AkapGridRow {
  const arah = d.arahRute || sections[0]?.directions[0]?.arahRute || 'BANDUNG - PKU';
  const section =
    sections.find((s) => s.id === d.seriGroupId) || findSectionForRoute(arah, sections, d.seriKode);
  const dirConfig = findDirectionConfig(arah, sections, d.seriKode);
  const cpVals = Array.isArray(d.checkpoints)
    ? normalizeSixVals(dirConfig.checkpoints.map((k, i) => {
        const m = d.checkpoints!.find((c) => c.kodeTitik.toUpperCase() === k.toUpperCase()) || d.checkpoints![i];
        return m?.jumlahCctv;
      }))
    : Array(6).fill('');

  return {
    localId: d.localId || makeLocalId(),
    slotUrutan: Number(d.slotUrutan) || fallbackOrder,
    seriGroupId: section.id,
    seriKode: d.seriKode || section.seriKode,
    armadaId: '',
    isBackupArmada: false,
    backupArmadaLabel: '',
    arahRute: dirConfig.arahRute,
    namaSopir: d.namaSopir || '',
    jamKeberangkatan: d.jamKeberangkatan || dirConfig.defaultTimes[0] || '06.00',
    manifestVal: d.manifestVal !== null && d.manifestVal !== undefined ? String(d.manifestVal) : '',
    checkpointVals: cpVals,
    selisihTanya: d.selisihTanya !== null && d.selisihTanya !== undefined ? String(d.selisihTanya) : '',
    jumlahNumpangTransit:
      d.jumlahNumpangTransit !== null && d.jumlahNumpangTransit !== undefined
        ? String(d.jumlahNumpangTransit)
        : '',
    jumlahAkhir: d.jumlahAkhir !== null && d.jumlahAkhir !== undefined ? String(d.jumlahAkhir) : '',
    statusReport: (d.statusReport as StatusReportPenumpang) || 'BELUM_DIPERIKSA',
    warnaStatus: (d.warnaStatus as WarnaStatus) || 'PUTIH',
    manualColor: Boolean(d.manualColor),
    catatan: d.catatan || '',
    buktiCekFiles: [],
  };
}

interface Props {
  armadas: Armada[];
  katalogKelas: KatalogKelas[];
  tanggal?: string;
  onTanggalChange?: (nextDate: string) => void;
  onEscalate: (report: ReportPenumpang) => void;
  onSaved?: () => void;
}

const COL_ORDER = ['manifest', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'tanya', 'akhir'];

export const ReportPenumpangAkapGrid = React.forwardRef<ReportGridHandle, Props>(({
  armadas,
  katalogKelas,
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
  const [rows, setRows] = useState<AkapGridRow[]>([]);
  const [deletedIds, setDeletedIds] = useState<number[]>([]);
  const [drivers, setDrivers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [editVersion, setEditVersion] = useState(0);
  const [showLegend, setShowLegend] = useState(true);

  const editVersionRef = useRef(0);
  const lastSavedVersionRef = useRef(0);
  const inFlightPromiseRef = useRef<Promise<AkapGridRow[] | null> | null>(null);
  const inFlightVersionRef = useRef(-1);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  const rowsRef = useRef<AkapGridRow[]>(rows);
  rowsRef.current = rows;
  const deletedIdsRef = useRef<number[]>(deletedIds);
  deletedIdsRef.current = deletedIds;
  const tanggalRef = useRef(tanggal);
  tanggalRef.current = tanggal;
  const canSaveRef = useRef(canSave);
  canSaveRef.current = canSave;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  const markDirty = useCallback(() => {
    editVersionRef.current += 1;
    setEditVersion(editVersionRef.current);
    setDirty(true);
  }, []);

  const [notePopup, setNotePopup] = useState<{ localId: string; top: number; left: number } | null>(null);
  const [hoverNote, setHoverNote] = useState<{ localId: string; top: number; left: number } | null>(null);

  const [backupModal, setBackupModal] = useState<{
    targetLocalId: string | null;
    seriGroupId: string;
    seriKode: string;
    arahRute: string;
    platNomor: string;
    namaBus: string;
    namaSopir: string;
    jamKeberangkatan: string;
  } | null>(null);
  const [buktiCekModalLocalId, setBuktiCekModalLocalId] = useState<string | null>(null);

  const tableRef = useRef<HTMLTableElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const notePopupRef = useRef<HTMLDivElement>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const ketCellRefs = useRef<Record<string, HTMLTableCellElement | null>>({});

  const akapArmadas = useMemo(
    () => armadas.filter((a) => a.jenisTrayek === 'AKAP').sort((a, b) => a.platNomor.localeCompare(b.platNomor)),
    [armadas]
  );

  const sections = useMemo(() => buildAkapSeriSections(katalogKelas), [katalogKelas]);
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;

  // Re-sinkronkan mapping seksi baris bila katalogKelas selesai dimuat / diubah setelah sheet terbuka
  useEffect(() => {
    setRows((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((r) => {
        const currentExists = sections.some((s) => s.id === r.seriGroupId);
        const mapped = findSectionForRoute(r.arahRute, sections, r.seriKode);
        if (!currentExists || (mapped.id !== r.seriGroupId && mapped.allowedSeriCodes.some((c) => normalizeSeriCode(c) === normalizeSeriCode(r.seriKode)))) {
          if (mapped.id !== r.seriGroupId) {
            changed = true;
            return { ...r, seriGroupId: mapped.id };
          }
        }
        return r;
      });
      return changed ? next : prev;
    });
  }, [sections]);

  const kelasByCode = useMemo(() => {
    const map = new Map<string, KatalogKelas>();
    for (const k of katalogKelas) {
      map.set(normalizeSeriCode(k.kodeSeri), k);
    }
    return map;
  }, [katalogKelas]);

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
      if (!insidePopup && !insideAnchor) setNotePopup(null);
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

  const loadSheet = useCallback(async (tgl: string) => {
    setLoading(true);
    try {
      const res = await api.get<{
        tanggal: string;
        rows: ReportPenumpang[];
        draftRows?: DraftAkapPayload[];
        drivers: string[];
      }>('/report-penumpang/daily-sheet', {
        params: { jenisTrayek: 'AKAP', tanggal: tgl },
      });
      const currentSections = sectionsRef.current;
      const dbRows = res.data.rows.map((r, i) => toAkapGridRow(r, i, currentSections));
      const draftRows = (res.data.draftRows || []).map((d, i) =>
        hydrateDraftRow(d, dbRows.length + i + 1, currentSections)
      );
      const merged = [...dbRows, ...draftRows]
        .sort((a, b) => a.slotUrutan - b.slotUrutan)
        .map((r, i) => ({ ...r, slotUrutan: i + 1 }));
      setRows(merged);
      setDrivers(res.data.drivers || []);
      setDeletedIds([]);
      setDirty(false);
      editVersionRef.current = 0;
      lastSavedVersionRef.current = 0;
      setEditVersion(0);
    } catch (err) {
      toastRef.current.error(getApiError(err, 'Gagal memuat sheet AKAP harian.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSheet(tanggal);
  }, [tanggal, loadSheet]);

  const buildCheckpointsPayload = useCallback((r: AkapGridRow) => {
    const dir = findDirectionConfig(r.arahRute, sectionsRef.current, r.seriKode);
    return dir.checkpoints.map((kode, i) => {
      const meta = getCheckpointMeta(kode);
      const raw = r.statusReport === 'TIDAK_ADA_CCTV' ? '' : r.checkpointVals[i] ?? '';
      return {
        urutan: i + 1,
        kodeTitik: kode,
        namaTitik: meta.keterangan,
        jumlahCctv: toPayloadNonNegInt(raw),
      };
    });
  }, []);

  const buildAkapPayload = useCallback(
    (targetRows: AkapGridRow[], targetDeletedIds: number[]): Record<string, unknown> | null => {
      const payloadRows: Record<string, unknown>[] = [];
      const draftRows: Record<string, unknown>[] = [];

      targetRows.forEach((r, idx) => {
        const urutan = idx + 1;
        const checkpoints = buildCheckpointsPayload(r);
        const base = {
          slotUrutan: urutan,
          seriKode: r.seriKode,
          arahRute: r.arahRute,
          namaSopir: r.namaSopir.trim(),
          jamKeberangkatan: r.jamKeberangkatan.trim() || '06.00',
          manifestVal: toPayloadNonNegInt(r.manifestVal),
          checkpoints,
          selisihTanya: toPayloadSignedInt(r.selisihTanya),
          jumlahNumpangTransit:
            r.statusReport === 'NUMPANG_TRANSIT' ? toPayloadNonNegInt(r.jumlahNumpangTransit) : null,
          jumlahAkhir: toPayloadNonNegInt(r.jumlahAkhir),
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
          draftRows.push({ localId: r.localId, seriGroupId: r.seriGroupId, ...base });
        }
      });

      if (payloadRows.length === 0 && draftRows.length === 0 && targetDeletedIds.length === 0) {
        return null;
      }

      return {
        jenisTrayek: 'AKAP',
        tanggalPerjalanan: tanggalRef.current,
        rows: payloadRows,
        draftRows,
        deletedIds: targetDeletedIds,
      };
    },
    [buildCheckpointsPayload]
  );

  const patchDbIdsOntoRows = useCallback((prev: AkapGridRow[], dbRows: ReportPenumpang[]): AkapGridRow[] => {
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
      targetRows: AkapGridRow[],
      options?: { silent?: boolean; skipStateMerge?: boolean; mode?: 'manual' | 'auto' | 'flush' }
    ): Promise<AkapGridRow[] | null> => {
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
      const payload = buildAkapPayload(targetRows, deletedAtStart);

      if (!payload) {
        lastSavedVersionRef.current = Math.max(lastSavedVersionRef.current, versionAtStart);
        if (!unmountedRef.current && editVersionRef.current === versionAtStart) {
          setDirty(false);
        }
        if (!options?.silent && mode === 'manual') {
          toastRef.current.warning('Belum ada baris atau template AKAP untuk disimpan.');
        }
        return null;
      }

      inFlightVersionRef.current = versionAtStart;
      if (!unmountedRef.current) setSaving(true);

      let latestDbRows: ReportPenumpang[] = [];

      const runPromise = (async (): Promise<AkapGridRow[] | null> => {
        try {
          const res = await api.post<{
            rows: ReportPenumpang[];
            draftRows?: DraftAkapPayload[];
            message: string;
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
            const currentSections = sectionsRef.current;
            const dbRows = latestDbRows.map((r, i) => toAkapGridRow(r, i, currentSections));
            const returnedDrafts = (res.data.draftRows || []).map((d, i) =>
              hydrateDraftRow(d, dbRows.length + i + 1, currentSections)
            );
            const mergedSaved = [...dbRows, ...returnedDrafts]
              .sort((a, b) => a.slotUrutan - b.slotUrutan)
              .map((r, i) => ({ ...r, slotUrutan: i + 1 }));
            if (!unmountedRef.current) {
              setRows(mergedSaved);
              if (editVersionRef.current === versionAtStart) {
                setDirty(false);
              }
            }
            if (!options?.silent) {
              toastRef.current.success(`${res.data.message} Data 6 titik CCTV & Okupansi terupdate.`);
            }
            if (mode === 'manual') onSaved?.();
            return mergedSaved;
          }

          if (!unmountedRef.current && editVersionRef.current === versionAtStart) {
            setDirty(false);
          }
          if (!options?.silent) {
            toastRef.current.success(`${res.data.message} Data 6 titik CCTV & Okupansi terupdate.`);
          }
          if (mode === 'manual') onSaved?.();
          return null;
        } catch (err) {
          toastRef.current.error(getApiError(err, 'Gagal menyimpan sheet AKAP harian.'));
          return null;
        } finally {
          inFlightPromiseRef.current = null;
          inFlightVersionRef.current = -1;
          if (!unmountedRef.current) setSaving(false);

          if (
            editVersionRef.current > lastSavedVersionRef.current &&
            canSaveRef.current &&
            !loadingRef.current
          ) {
            if (unmountedRef.current) {
              const patchedRows = patchDbIdsOntoRows(rowsRef.current, latestDbRows);
              const latestPayload = buildAkapPayload(patchedRows, deletedIdsRef.current);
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
    [buildAkapPayload, patchDbIdsOntoRows, onSaved]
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
      const payload = buildAkapPayload(rowsRef.current, deletedIdsRef.current);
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
  }, [buildAkapPayload]);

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
        const payload = buildAkapPayload(rowsRef.current, deletedIdsRef.current);
        if (payload) {
          lastSavedVersionRef.current = editVersionRef.current;
          postDailySheetKeepalive(payload).catch(() => {});
        }
      }
    };
  }, [buildAkapPayload]);

  const handleChangeDate = useCallback(
    async (nextDate: string) => {
      if (!nextDate || nextDate === tanggal) return;
      await flushSave();
      setTanggal(nextDate);
    },
    [tanggal, flushSave, setTanggal]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving && hasPermission('report.create')) handleSaveAll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSaveAll, saving, hasPermission]);

  const updateRow = (localId: string, patch: Partial<AkapGridRow>) => {
    markDirty();
    setRows((prev) =>
      prev.map((r) => {
        if (r.localId !== localId) return r;
        const merged: AkapGridRow = { ...r, ...patch };
        if (
          patch.manualColor !== true &&
          (
            'statusReport' in patch ||
            'manifestVal' in patch ||
            'checkpointVals' in patch ||
            'jumlahNumpangTransit' in patch
          )
        ) {
          merged.warnaStatus = computeAkapPreview(merged).autoWarna;
          merged.manualColor = false;
        }
        return merged;
      })
    );
  };

  const updateCheckpoint = (row: AkapGridRow, cpIdx: number, value: string) => {
    const next = [...row.checkpointVals];
    next[cpIdx] = value;
    updateRow(row.localId, { checkpointVals: next, selisihTanya: '' });
  };

  const fillCheckpointsFromManifest = (row: AkapGridRow) => {
    if (row.manifestVal.trim() === '') {
      toastRef.current.warning('Isi angka Manifest terlebih dahulu.');
      return;
    }
    updateRow(row.localId, {
      checkpointVals: Array(6).fill(row.manifestVal.trim()),
      selisihTanya: '',
      jumlahAkhir: row.jumlahAkhir.trim() === '' ? row.manifestVal.trim() : row.jumlahAkhir,
    });
  };

  const generateAkapTemplate = () => {
    const existingKeys = new Set(
      rows.map((r) => `${r.seriGroupId}|${r.arahRute}|${r.jamKeberangkatan.replace(':', '.').trim()}`)
    );
    const created: AkapGridRow[] = [];
    let counter = rows.length;

    for (const sec of sections) {
      for (const dir of sec.directions) {
        const seenCount = new Map<string, number>();
        for (const jam of dir.defaultTimes) {
          const count = (seenCount.get(jam) || 0) + 1;
          seenCount.set(jam, count);
          const already = rows.filter(
            (r) =>
              r.seriGroupId === sec.id &&
              r.arahRute === dir.arahRute &&
              r.jamKeberangkatan.replace(':', '.').trim() === jam
          ).length;
          if (already >= count) continue;
          if (existingKeys.has(`${sec.id}|${dir.arahRute}|${jam}`) && count === 1) continue;

          created.push({
            localId: makeLocalId(),
            slotUrutan: ++counter,
            seriGroupId: sec.id,
            seriKode: sec.seriKode,
            armadaId: '',
            isBackupArmada: false,
            backupArmadaLabel: '',
            arahRute: dir.arahRute,
            namaSopir: '',
            jamKeberangkatan: jam,
            manifestVal: '',
            checkpointVals: Array(6).fill(''),
            selisihTanya: '',
            jumlahNumpangTransit: '',
            jumlahAkhir: '',
            statusReport: 'BELUM_DIPERIKSA',
            warnaStatus: 'PUTIH',
            manualColor: false,
            catatan: '',
            buktiCekFiles: [],
          });
        }
      }
    }

    if (created.length === 0) {
      toastRef.current.info(
        `Template standar ${sections.length} Seri AKAP sudah tersedia pada tanggal ini. Gunakan "+ Baris" di tiap Seri untuk menambah unit.`
      );
      return;
    }

    const nextRows = [...rows, ...created].map((r, i) => ({ ...r, slotUrutan: i + 1 }));
    rowsRef.current = nextRows;
    setRows(nextRows);
    markDirty();
    saveRowsToServer(nextRows, { silent: true, mode: 'manual' });
    toastRef.current.success(`${created.length} slot template AKAP ditambahkan & tersimpan otomatis sebagai draft.`);
  };

  const addRowForSection = (sectionId: string, arahRute: string, defaultJam: string) => {
    const sec = sections.find((s) => s.id === sectionId) || sections[0];
    setRows((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        slotUrutan: prev.length + 1,
        seriGroupId: sec.id,
        seriKode: sec.seriKode,
        armadaId: '',
        isBackupArmada: false,
        backupArmadaLabel: '',
        arahRute,
        namaSopir: '',
        jamKeberangkatan: defaultJam,
        manifestVal: '',
        checkpointVals: Array(6).fill(''),
        selisihTanya: '',
        jumlahNumpangTransit: '',
        jumlahAkhir: '',
        statusReport: 'BELUM_DIPERIKSA',
        warnaStatus: 'PUTIH',
        manualColor: false,
        catatan: '',
        buktiCekFiles: [],
      },
    ]);
    markDirty();
  };

  const flipDirection = (row: AkapGridRow) => {
    const sec =
      sections.find((s) => s.id === row.seriGroupId) || findSectionForRoute(row.arahRute, sections, row.seriKode);
    const other = sec.directions.find((d) => d.arahRute !== row.arahRute) || sec.directions[0];
    // Balik urutan nilai titik CCTV agar tetap mengikuti kota aslinya
    updateRow(row.localId, {
      arahRute: other.arahRute,
      checkpointVals: [...row.checkpointVals].reverse(),
    });
  };

  const openBackupModal = (row?: AkapGridRow) => {
    if (row) {
      const parts = (row.backupArmadaLabel || '').split(' - ');
      const sec = sections.find((s) => s.id === row.seriGroupId) || sections[0];
      setBackupModal({
        targetLocalId: row.localId,
        seriGroupId: sec.id,
        seriKode: row.seriKode || sec.seriKode,
        arahRute: row.arahRute,
        platNomor: parts[0]?.trim() || '',
        namaBus: parts.slice(1).join(' - ').trim() || 'PARIWISATA',
        namaSopir: row.namaSopir || '',
        jamKeberangkatan: row.jamKeberangkatan || '06.00',
      });
    } else {
      const firstSec = sections[0];
      setBackupModal({
        targetLocalId: null,
        seriGroupId: firstSec.id,
        seriKode: firstSec.seriKode,
        arahRute: firstSec.directions[0].arahRute,
        platNomor: '',
        namaBus: 'PARIWISATA',
        namaSopir: '',
        jamKeberangkatan: '10.00',
      });
    }
  };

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
    const sec = sections.find((s) => s.id === backupModal.seriGroupId) || sections[0];
    const resolvedSeriKode = backupModal.seriKode || sec.seriKode;

    if (backupModal.targetLocalId) {
      updateRow(backupModal.targetLocalId, {
        armadaId: '',
        isBackupArmada: true,
        backupArmadaLabel: label,
        seriGroupId: sec.id,
        seriKode: resolvedSeriKode,
        arahRute: backupModal.arahRute,
        namaSopir: backupModal.namaSopir.trim(),
        jamKeberangkatan: backupModal.jamKeberangkatan.trim().replace(':', '.') || '06.00',
      });
    } else {
      setRows((prev) => [
        ...prev,
        {
          localId: makeLocalId(),
          slotUrutan: prev.length + 1,
          seriGroupId: sec.id,
          seriKode: resolvedSeriKode,
          armadaId: '',
          isBackupArmada: true,
          backupArmadaLabel: label,
          arahRute: backupModal.arahRute,
          namaSopir: backupModal.namaSopir.trim(),
          jamKeberangkatan: backupModal.jamKeberangkatan.trim().replace(':', '.') || '06.00',
          manifestVal: '',
          checkpointVals: Array(6).fill(''),
          selisihTanya: '',
          jumlahNumpangTransit: '',
          jumlahAkhir: '',
          statusReport: 'BELUM_DIPERIKSA',
          warnaStatus: 'PUTIH',
          manualColor: false,
          catatan: '',
          buktiCekFiles: [],
        },
      ]);
      markDirty();
    }
    toastRef.current.info(`Armada Backup (${label}) ditambahkan pada ${resolvedSeriKode} & akan tersimpan otomatis.`);
    setBackupModal(null);
  };

  const handleArmadaChange = (row: AkapGridRow, nextArmadaIdStr: string) => {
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
      seriKode: arm?.kelas?.kodeSeri || row.seriKode,
      namaSopir: arm?.namaSopir ? arm.namaSopir : row.namaSopir,
    });
  };

  const handleStatusChange = (row: AkapGridRow, nextStatus: StatusReportPenumpang) => {
    updateRow(row.localId, {
      statusReport: nextStatus,
      manualColor: false,
      selisihTanya: '',
      ...(nextStatus === 'TIDAK_ADA_CCTV' ? { checkpointVals: Array(6).fill('') } : {}),
      ...(nextStatus !== 'NUMPANG_TRANSIT' ? { jumlahNumpangTransit: '' } : {}),
    });
    if (nextStatus === 'NUMPANG_TRANSIT') {
      requestAnimationFrame(() => openNotePopupFor(row.localId));
    } else if (notePopup?.localId === row.localId) {
      setNotePopup(null);
    }
  };

  const handleNoteTextChange = (row: AkapGridRow, text: string) => {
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

  const handleQuickAddCategory = (row: AkapGridRow, category: string) => {
    const lines = row.catatan.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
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
    if (!updated) nextLines.push(`1 ${category}`);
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

  const cycleColor = (row: AkapGridRow) => {
    const order: WarnaStatus[] = ['HIJAU', 'KUNING', 'MERAH', 'PUTIH'];
    const next = order[(order.indexOf(row.warnaStatus) + 1) % order.length];
    updateRow(row.localId, { warnaStatus: next, manualColor: true });
  };

  const duplicateRow = (row: AkapGridRow) => {
    const copy: AkapGridRow = {
      ...row,
      localId: makeLocalId(),
      id: undefined,
      pelanggaran: null,
      buktiCekFiles: [],
    };
    setRows((prev) => {
      const idx = prev.findIndex((p) => p.localId === row.localId);
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next.map((r, i) => ({ ...r, slotUrutan: i + 1 }));
    });
    markDirty();
  };

  const deleteRow = (row: AkapGridRow) => {
    if (row.id) setDeletedIds((prev) => [...prev, row.id!]);
    setRows((prev) => prev.filter((r) => r.localId !== row.localId).map((r, i) => ({ ...r, slotUrutan: i + 1 })));
    markDirty();
  };

  // Handler PDF Bukti Pengecekan per Armada AKAP
  const activeBuktiCekRow = useMemo(
    () => (buktiCekModalLocalId ? rows.find((r) => r.localId === buktiCekModalLocalId) || null : null),
    [buktiCekModalLocalId, rows]
  );

  const handleEnsureSavedAkapReportId = useCallback(async (): Promise<number | null> => {
    if (!activeBuktiCekRow) return null;
    if (activeBuktiCekRow.id) return activeBuktiCekRow.id;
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
          r.slotUrutan === activeBuktiCekRow.slotUrutan &&
          r.jamKeberangkatan === activeBuktiCekRow.jamKeberangkatan &&
          r.arahRute === activeBuktiCekRow.arahRute
      ) ||
      savedRows.find(
        (r) =>
          Boolean(r.id) &&
          ((activeBuktiCekRow.armadaId !== '' && r.armadaId === activeBuktiCekRow.armadaId) ||
            (activeBuktiCekRow.isBackupArmada &&
              r.backupArmadaLabel === activeBuktiCekRow.backupArmadaLabel)) &&
          r.jamKeberangkatan === activeBuktiCekRow.jamKeberangkatan
      );
    if (!matched?.id) {
      toastRef.current.error('Baris belum tersimpan. Klik "Simpan Semua" lalu unggah ulang PDF.');
      return null;
    }
    setBuktiCekModalLocalId(matched.localId);
    return matched.id;
  }, [activeBuktiCekRow, hasPermission, saveRowsToServer, rows]);

  const handleBuktiCekUploaded = useCallback(
    (reportId: number, uploaded: ReportPenumpangAttachment) => {
      setRows((prev) =>
        prev.map((r) =>
          r.localId === buktiCekModalLocalId || r.id === reportId
            ? { ...r, buktiCekFiles: [uploaded, ...r.buktiCekFiles] }
            : r
        )
      );
    },
    [buktiCekModalLocalId]
  );

  const handleBuktiCekDeleted = useCallback((detailId: number) => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        buktiCekFiles: r.buktiCekFiles.filter((f) => f.id !== detailId),
      }))
    );
  }, []);

  // Visual row order for ArrowUp/ArrowDown navigation
  const visualRowIds = useMemo(() => {
    const ordered: string[] = [];
    for (const sec of sections) {
      for (const dir of sec.directions) {
        rows
          .filter((r) => r.seriGroupId === sec.id && r.arahRute === dir.arahRute)
          .forEach((r) => ordered.push(r.localId));
      }
    }
    return ordered;
  }, [rows, sections]);

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    localId: string,
    colKey: string
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const curIdx = visualRowIds.indexOf(localId);
      if (curIdx === -1) return;
      const nextIdx = e.key === 'ArrowUp' ? curIdx - 1 : curIdx + 1;
      if (nextIdx < 0 || nextIdx >= visualRowIds.length) return;
      const targetId = visualRowIds[nextIdx];
      const el = tableRef.current?.querySelector<HTMLInputElement>(
        `input[data-row-id="${targetId}"][data-col="${colKey}"]`
      );
      if (el) {
        e.preventDefault();
        el.focus();
        el.select();
      }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const colIdx = COL_ORDER.indexOf(colKey);
      if (colIdx === -1) return;
      const input = e.currentTarget;
      const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      if (e.key === 'ArrowRight' && atEnd && colIdx < COL_ORDER.length - 1) {
        const el = tableRef.current?.querySelector<HTMLInputElement>(
          `input[data-row-id="${localId}"][data-col="${COL_ORDER[colIdx + 1]}"]`
        );
        if (el) {
          e.preventDefault();
          el.focus();
          el.select();
        }
      } else if (e.key === 'ArrowLeft' && atStart && colIdx > 0) {
        const el = tableRef.current?.querySelector<HTMLInputElement>(
          `input[data-row-id="${localId}"][data-col="${COL_ORDER[colIdx - 1]}"]`
        );
        if (el) {
          e.preventDefault();
          el.focus();
          el.select();
        }
      }
    }
  };

  const summary = useMemo(() => {
    let totalTrip = 0;
    let totalManifest = 0;
    let totalAkhir = 0;
    const anomali = {
      manifestBelumFix: 0,
      tidakAdaSuratJalan: 0,
      tidakAdaKeterangan: 0,
      perjalananOff: 0,
    };

    for (const r of rows) {
      const p = computeAkapPreview(r);
      if (r.statusReport !== 'PERJALANAN_OFF') {
        if (r.armadaId !== '' || r.isBackupArmada || p.manifest !== null) totalTrip++;
        totalManifest += p.manifest || 0;
        totalAkhir += p.akhirNum || 0;
      }
      if (r.statusReport === 'MANIFEST_BELUM_FIX') anomali.manifestBelumFix++;
      if (r.statusReport === 'TIDAK_ADA_SJ') anomali.tidakAdaSuratJalan++;
      if (r.statusReport === 'TIDAK_ADA_KETERANGAN') anomali.tidakAdaKeterangan++;
      if (r.statusReport === 'PERJALANAN_OFF') anomali.perjalananOff++;
    }
    return { totalTrip, totalManifest, totalAkhir, anomali };
  }, [rows]);

  const modalSection = backupModal
    ? sections.find((s) => s.id === backupModal.seriGroupId) || sections[0]
    : sections[0];

  return (
    <div className="space-y-4">
      <datalist id="tam-akap-driver-suggestions">
        {drivers.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>

      {/* Toolbar Navigasi Tanggal + Legenda Warna */}
      <div className="no-print grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        <Card className="p-0 overflow-hidden xl:col-span-9 flex flex-col justify-between shadow-sm">
          {/* Row 1 */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-tam-sand/80 bg-gradient-to-r from-tam-canvas/70 via-white to-white">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-tam-brown-900 to-tam-brown-800 px-3 py-1.5 text-[11px] font-extrabold tracking-wide text-tam-gold-light shadow-sm">
                <CalendarDays className="h-3.5 w-3.5" />
                JENIS MOBIL AKAP
              </span>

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
                    aria-label="Pilih tanggal AKAP"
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

          {/* Row 2 */}
          {hasPermission('report.create') && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={generateAkapTemplate}>
                  <Sparkles className="h-3.5 w-3.5 text-tam-bronze" /> Template AKAP
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openBackupModal()}
                  title="Tambah bus pariwisata / cadangan tanpa menyimpan ke Data Armada"
                  className="border-violet-300 text-violet-800 hover:bg-violet-50"
                >
                  <BusFront className="h-3.5 w-3.5 text-violet-700" /> Armada Backup
                </Button>
                <span className="hidden sm:block h-5 w-px bg-tam-sand mx-0.5" />
                <Button
                  variant={showLegend ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => setShowLegend((v) => !v)}
                >
                  <BookOpen className="h-3.5 w-3.5 text-tam-bronze" /> Panduan Titik (CATATAN)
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
              <span className="truncate"><strong>HIJAU:</strong> Semua 6 titik sesuai / Oke</span>
            </div>
            <div className="flex items-center gap-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-900">
              <span className="h-2.5 w-2.5 rounded-full bg-yellow-400 shrink-0" />
              <span className="truncate"><strong>KUNING:</strong> Manifest Belum Fix / Cek</span>
            </div>
            <div className="flex items-center gap-2 rounded-md bg-red-50 border border-red-200 px-2 py-0.5 text-red-900">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500 shrink-0" />
              <span className="truncate"><strong>MERAH:</strong> CCTV &gt; Manifest / No SJ</span>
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
        <span>💡 <strong>Isi cepat 6 titik CCTV:</strong> isi angka <strong>Manifest</strong> lalu klik ikon <strong className="font-mono">→</strong> kecil untuk menyalin ke seluruh 6 titik CCTV sekaligus.</span>
        <span>• Sel merah otomatis menandakan titik CCTV &gt; Manifest.</span>
        <span>• Gunakan panah ← → ↑ ↓ atau Enter untuk navigasi cepat seperti Excel.</span>
      </div>

      {/* Header Khusus Cetak (Bersih — Hanya Data) */}
      <div className="print-only text-center mb-3">
        <div className="text-sm font-extrabold tracking-wide text-black">
          PT. TUNAS ANTARNUSA MUDA (PO TAM)
        </div>
        <div className="text-xs font-bold text-black">
          REPORT PENUMPANG AKAP — {formatIndoDayHeader(tanggal)}
        </div>
      </div>

      {/* AKAP Multi-Checkpoint Spreadsheet Table */}
      <Card className="overflow-hidden border-tam-brown-700/30">
        <div className="overflow-x-auto">
          <table ref={tableRef} className="w-full min-w-[1324px] border-collapse text-xs">
            <thead>
              <tr className="bg-orange-200/95 text-stone-900 font-extrabold text-[10px] uppercase tracking-tight">
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-left min-w-[215px]">
                  Plat Nomor
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[150px]">
                  Rute
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[108px]">
                  Crew
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[80px]">
                  Berangkat
                </th>
                <th colSpan={8} className="border border-stone-400/70 px-2 py-1 text-center">
                  Jumlah Penumpang
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-2 py-1.5 text-center w-[160px]">
                  Keterangan
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-1.5 py-1.5 text-center w-[66px]">
                  Jumlah Akhir
                </th>
                <th
                  rowSpan={2}
                  className="border border-stone-400/70 px-1 py-1.5 text-center w-[64px]"
                  title="Upload PDF Bukti Pengecekan per Armada"
                >
                  Bukti Cek
                </th>
                <th rowSpan={2} className="border border-stone-400/70 px-1 py-1.5 text-center w-[76px] no-print">
                  Aksi
                </th>
              </tr>
              <tr className="bg-orange-100 text-stone-900 font-extrabold text-[10px] uppercase">
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[64px]">Manifest</th>
                <th colSpan={6} className="border border-stone-400/70 px-1 py-1 text-center">
                  CCTV (6 Titik Pengecekan)
                </th>
                <th className="border border-stone-400/70 px-1 py-1 text-center w-[42px]" title="Max CCTV - Manifest - Jml Transit">
                  ?
                </th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={16} className="py-12 text-center text-tam-muted font-medium">
                    Memuat sheet AKAP harian...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={16} className="py-12 text-center space-y-2 bg-white">
                    <div className="text-sm font-bold text-tam-brown-900">
                      Belum ada data Report Penumpang AKAP pada {formatIndoDayHeader(tanggal)}
                    </div>
                    <p className="text-xs text-tam-muted">
                      Klik <strong>"Template AKAP"</strong> untuk langsung membuat struktur {sections.length} Seri aktif sesuai Katalog Kelas AKAP.
                    </p>
                    <div className="pt-2">
                      <Button variant="gold" size="sm" onClick={generateAkapTemplate}>
                        <Sparkles className="h-3.5 w-3.5" /> Generate Template AKAP Sekarang
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : (
                sections.map((sec) => {
                  const secRows = rows.filter((r) => r.seriGroupId === sec.id);
                  const secSubtotal = secRows.reduce((sum, r) => {
                    if (r.statusReport === 'PERJALANAN_OFF') return sum;
                    return sum + (computeAkapPreview(r).akhirNum || 0);
                  }, 0);

                  return (
                    <React.Fragment key={sec.id}>
                      {/* Section Header Banner (Seri A/B/F/G) */}
                      <tr className="bg-stone-300/90 text-stone-900">
                        <td colSpan={16} className="border border-stone-400/80 px-2.5 py-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`h-3 w-1.5 rounded-full ${sec.accentHex ? '' : sec.accentClass}`}
                                style={sec.accentHex ? { backgroundColor: sec.accentHex } : undefined}
                              />
                              <span className="text-[11px] font-extrabold tracking-wide uppercase">
                                {sec.title}
                              </span>
                              {sec.allowedSeriCodes.map((code) => {
                                const kl = kelasByCode.get(normalizeSeriCode(code));
                                return (
                                  <span
                                    key={code}
                                    style={{ backgroundColor: kl?.warnaBadge || '#57534E' }}
                                    className="inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm"
                                    title={kl ? `${kl.kodeSeri} — ${kl.kategoriKelas} (${kl.jumlahSeat} seat)` : code}
                                  >
                                    {code}
                                    {kl?.kategoriKelas ? ` · ${kl.kategoriKelas}` : ''}
                                  </span>
                                );
                              })}
                              <span className="text-[10px] font-semibold text-stone-600">
                                ({secRows.length} baris)
                              </span>
                            </div>
                            {hasPermission('report.create') && (
                              <div className="flex flex-wrap items-center gap-1 no-print">
                                {sec.directions.map((dir) => (
                                  <button
                                    key={dir.arahRute}
                                    type="button"
                                    onClick={() =>
                                      addRowForSection(sec.id, dir.arahRute, dir.defaultTimes[0] || '06.00')
                                    }
                                    className="inline-flex items-center gap-1 rounded bg-white/90 hover:bg-white border border-stone-400/70 px-2 py-0.5 text-[10px] font-bold text-stone-800 transition"
                                    title={`Tambah baris ${dir.arahRute}`}
                                  >
                                    <Plus className="h-2.5 w-2.5 text-tam-bronze" /> {dir.arahRute}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>

                      {sec.directions.map((dir) => {
                        const dirRows = secRows.filter((r) => r.arahRute === dir.arahRute);
                        if (dirRows.length === 0) return null;

                        return (
                          <React.Fragment key={`${sec.id}-${dir.arahRute}`}>
                            {/* Dynamic 6 Checkpoint Column Sub-Header Row */}
                            <tr className="bg-stone-100/95 text-stone-700 text-[9px] font-extrabold uppercase tracking-tight">
                              <td colSpan={4} className="border border-stone-300 px-2 py-0.5 text-right text-stone-500">
                                Titik Pengecekan {dir.arahRute} →
                              </td>
                              <td className="border border-stone-300 px-1 py-0.5 text-center text-stone-400">
                                —
                              </td>
                              {dir.checkpoints.map((kode, cIdx) => {
                                const meta = getCheckpointMeta(kode);
                                return (
                                  <th
                                    key={`${dir.arahRute}-${kode}-${cIdx}`}
                                    title={`${meta.keterangan}: ${meta.lokasi}`}
                                    className="border border-stone-300 bg-orange-50/90 px-1 py-1 text-center text-[9.5px] font-extrabold text-tam-brown-900 w-[52px] cursor-help"
                                  >
                                    {kode}
                                  </th>
                                );
                              })}
                              <td colSpan={5} className="border border-stone-300 px-1 py-0.5" />
                            </tr>

                            {/* Direction Rows */}
                            {dirRows.map((row) => {
                              const calc = computeAkapPreview(row);
                              const ketOpt =
                                KETERANGAN_OPTIONS.find((o) => o.value === row.statusReport) || KETERANGAN_OPTIONS[0];
                              const plateClass = WARNA_PLATE_BG[row.warnaStatus] || WARNA_PLATE_BG.PUTIH;
                              const selectedArmada = row.armadaId
                                ? armadas.find((a) => a.id === Number(row.armadaId))
                                : undefined;
                              const batangan = selectedArmada?.namaSopir?.trim() || '';
                              const isSubstituteDriver =
                                batangan !== '' &&
                                row.namaSopir.trim() !== '' &&
                                row.namaSopir.trim().toLowerCase() !== batangan.toLowerCase();

                              return (
                                <tr key={row.localId} className="hover:brightness-[0.985] transition">
                                  {/* PLAT NOMOR */}
                                  <td className={`border border-stone-300 px-1.5 py-1 ${plateClass}`}>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => cycleColor(row)}
                                        title="Klik untuk ganti warna status (Hijau / Kuning / Merah / Putih)"
                                        className={`no-print h-3 w-3 rounded-full shrink-0 shadow-sm ${WARNA_DOT[row.warnaStatus]}`}
                                      />
                                      {row.isBackupArmada ? (
                                        <div className="flex items-center gap-1 w-full min-w-0">
                                          <span className="shrink-0 rounded bg-violet-700 px-1 py-0.5 text-[9px] font-extrabold uppercase text-white">
                                            Backup
                                          </span>
                                          <span
                                            className="flex-1 min-w-0 truncate text-[10.5px] font-bold"
                                            title={`${row.backupArmadaLabel} (Armada Backup — tidak tersimpan di Data Armada)`}
                                          >
                                            {row.backupArmadaLabel}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => openBackupModal(row)}
                                            className="shrink-0 p-0.5 rounded opacity-75 hover:opacity-100 hover:bg-black/10 no-print"
                                            title="Edit armada backup"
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
                                            className="shrink-0 p-0.5 rounded opacity-75 hover:opacity-100 hover:bg-black/10 no-print"
                                            title="Ganti kembali ke armada master"
                                          >
                                            <X className="h-3 w-3" />
                                          </button>
                                        </div>
                                      ) : (
                                        (() => {
                                          const allowedSet = new Set(sec.allowedSeriCodes.map(normalizeSeriCode));
                                          const sectionArmadas = akapArmadas.filter((a) =>
                                            allowedSet.has(normalizeSeriCode(a.kelas?.kodeSeri))
                                          );
                                          const currentIsOutside =
                                            selectedArmada &&
                                            !allowedSet.has(normalizeSeriCode(selectedArmada.kelas?.kodeSeri));
                                          const selectedSeriBadge = selectedArmada?.kelas;

                                          return (
                                            <div className="flex items-center gap-1 w-full min-w-0">
                                              {sec.allowedSeriCodes.length > 1 && selectedSeriBadge && (
                                                <span
                                                  style={{ backgroundColor: selectedSeriBadge.warnaBadge || '#44403C' }}
                                                  title={`${selectedSeriBadge.kodeSeri} — ${selectedSeriBadge.kategoriKelas}`}
                                                  className="shrink-0 rounded px-1 py-0.5 text-[8.5px] font-extrabold uppercase text-white leading-none"
                                                >
                                                  {selectedSeriBadge.kodeSeri.replace(/^SERI\s+/i, '')}
                                                </span>
                                              )}
                                              <select
                                                value={row.armadaId}
                                                onChange={(e) => handleArmadaChange(row, e.target.value)}
                                                className="no-print w-full min-w-0 bg-transparent text-[10.5px] font-bold focus:outline-none cursor-pointer truncate"
                                              >
                                                <option value="" className="bg-white text-stone-500">
                                                  — Pilih Plat {sec.allowedSeriCodes.join(' / ')} —
                                                </option>

                                                {currentIsOutside && selectedArmada && (
                                                  <optgroup label="Armada Terpilih Saat Ini" className="bg-white text-stone-700">
                                                    <option value={selectedArmada.id} className="bg-white text-stone-900">
                                                      {selectedArmada.platNomor} - {selectedArmada.namaArmada}
                                                    </option>
                                                  </optgroup>
                                                )}

                                                {sec.allowedSeriCodes.length > 1 ? (
                                                  sec.allowedSeriCodes.map((code) => {
                                                    const normCode = normalizeSeriCode(code);
                                                    const groupArmadas = sectionArmadas.filter(
                                                      (a) => normalizeSeriCode(a.kelas?.kodeSeri) === normCode
                                                    );
                                                    if (groupArmadas.length === 0) return null;
                                                    const kl = kelasByCode.get(normCode);
                                                    return (
                                                      <optgroup
                                                        key={code}
                                                        label={`${code}${kl?.kategoriKelas ? ` — ${kl.kategoriKelas}` : ''}`}
                                                        className="bg-white text-tam-brown-900 font-bold"
                                                      >
                                                        {groupArmadas.map((a) => (
                                                          <option
                                                            key={a.id}
                                                            value={a.id}
                                                            className="bg-white text-stone-900 font-normal"
                                                          >
                                                            {a.platNomor} - {a.namaArmada}
                                                          </option>
                                                        ))}
                                                      </optgroup>
                                                    );
                                                  })
                                                ) : (
                                                  sectionArmadas.map((a) => (
                                                    <option key={a.id} value={a.id} className="bg-white text-stone-900">
                                                      {a.platNomor} - {a.namaArmada}
                                                    </option>
                                                  ))
                                                )}

                                                {sectionArmadas.length === 0 && (
                                                  <option disabled value="__NONE__" className="bg-white text-stone-400">
                                                    (Belum ada armada {sec.allowedSeriCodes.join(' / ')} di Data Armada)
                                                  </option>
                                                )}

                                                <option value="__BACKUP__" className="bg-violet-50 text-violet-900 font-bold">
                                                  + Input Armada Backup / Pariwisata...
                                                </option>
                                              </select>
                                              <span className="print-only text-[8px] font-bold leading-tight whitespace-nowrap">
                                                {selectedArmada ? `${selectedArmada.platNomor} - ${selectedArmada.namaArmada}` : ''}
                                              </span>
                                            </div>
                                          );
                                        })()
                                      )}
                                    </div>
                                  </td>

                                  {/* RUTE (1-click flip direction within Seri) */}
                                  <td className="border border-stone-300 p-1 bg-white">
                                    <button
                                      type="button"
                                      onClick={() => flipDirection(row)}
                                      title="Klik untuk balik arah dalam seri ini"
                                      style={
                                        dir.pillHex
                                          ? { backgroundColor: dir.pillHex, borderColor: dir.pillHex, color: '#FFFFFF' }
                                          : undefined
                                      }
                                      className={`w-full rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold tracking-tight transition ${dir.pillClass}`}
                                    >
                                      {row.arahRute}
                                    </button>
                                  </td>

                                  {/* CREW */}
                                  <td
                                    className={`border border-stone-300 p-0.5 align-middle ${
                                      isSubstituteDriver ? 'bg-amber-50' : 'bg-white'
                                    }`}
                                  >
                                    <div className="flex items-center gap-0.5 h-6 px-1">
                                      <input
                                        list="tam-akap-driver-suggestions"
                                        value={row.namaSopir}
                                        onChange={(e) => updateRow(row.localId, { namaSopir: e.target.value })}
                                        placeholder={batangan || 'Crew'}
                                        title={
                                          isSubstituteDriver
                                            ? `Supir serep — Supir batangan: ${batangan}`
                                            : undefined
                                        }
                                        className={`w-full min-w-0 px-0.5 text-[10.5px] font-medium text-center bg-transparent focus:bg-tam-gold-soft/50 focus:outline-none ${
                                          isSubstituteDriver ? 'text-amber-900 font-semibold' : ''
                                        }`}
                                      />
                                      {isSubstituteDriver && (
                                        <button
                                          type="button"
                                          onClick={() => updateRow(row.localId, { namaSopir: batangan })}
                                          title={`Kembali ke supir batangan (${batangan})`}
                                          className="shrink-0 text-amber-700 hover:text-tam-brown-900"
                                        >
                                          <RotateCcw className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                  </td>

                                  {/* KEBERANGKATAN */}
                                  <td className="border border-stone-300 p-0.5 bg-white">
                                    <div className="flex items-center justify-center px-0.5">
                                      <input
                                        value={row.jamKeberangkatan}
                                        onChange={(e) =>
                                          updateRow(row.localId, { jamKeberangkatan: e.target.value })
                                        }
                                        placeholder="10.00"
                                        className="w-11 py-0.5 text-[10.5px] font-mono text-center bg-transparent focus:bg-tam-gold-soft/50 focus:outline-none"
                                      />
                                      <span className="text-[9px] text-stone-500">WIB</span>
                                    </div>
                                  </td>

                                  {/* MANIFEST + quick copy (=->) button */}
                                  <td className="group/man relative border border-stone-300 p-0.5 bg-white">
                                    <div className="flex items-center justify-center">
                                      <input
                                        type="number"
                                        min={0}
                                        data-row-id={row.localId}
                                        data-col="manifest"
                                        value={row.manifestVal}
                                        onChange={(e) =>
                                          updateRow(row.localId, {
                                            manifestVal: e.target.value,
                                            selisihTanya: '',
                                          })
                                        }
                                        onKeyDown={(e) => handleCellKeyDown(e, row.localId, 'manifest')}
                                        className="w-full py-0.5 px-0.5 text-[11px] font-mono font-bold text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => fillCheckpointsFromManifest(row)}
                                        title="Salin angka Manifest ke seluruh 6 titik CCTV"
                                        className="no-print absolute right-0.5 top-1/2 -translate-y-1/2 rounded bg-tam-gold-soft/90 hover:bg-tam-gold text-tam-brown-900 p-0.5 opacity-0 group-hover/man:opacity-100 focus:opacity-100 transition shadow-sm"
                                      >
                                        <ArrowRight className="h-2.5 w-2.5" />
                                      </button>
                                    </div>
                                  </td>

                                  {/* 6 CCTV CHECKPOINT INPUTS */}
                                  {dir.checkpoints.map((kode, cIdx) => {
                                    const cpVal = parseNullableNum(row.checkpointVals[cIdx] ?? '');
                                    const isOver =
                                      row.statusReport !== 'TIDAK_ADA_CCTV' &&
                                      cpVal !== null &&
                                      calc.manifest !== null &&
                                      cpVal > calc.manifest + calc.transitCount;
                                    const isUnder =
                                      row.statusReport !== 'TIDAK_ADA_CCTV' &&
                                      cpVal !== null &&
                                      calc.manifest !== null &&
                                      cpVal < calc.manifest;
                                    const meta = getCheckpointMeta(kode);

                                    return (
                                      <td
                                        key={`${row.localId}-cp-${cIdx}`}
                                        title={`${meta.keterangan}: ${meta.lokasi}`}
                                        className={`border border-stone-300 p-0.5 ${
                                          isOver
                                            ? 'bg-red-100'
                                            : isUnder
                                            ? 'bg-amber-50'
                                            : 'bg-white'
                                        }`}
                                      >
                                        <input
                                          type="number"
                                          min={0}
                                          data-row-id={row.localId}
                                          data-col={`c${cIdx}`}
                                          value={row.checkpointVals[cIdx] ?? ''}
                                          onChange={(e) => updateCheckpoint(row, cIdx, e.target.value)}
                                          onKeyDown={(e) => handleCellKeyDown(e, row.localId, `c${cIdx}`)}
                                          placeholder={row.statusReport === 'TIDAK_ADA_CCTV' ? '—' : ''}
                                          disabled={row.statusReport === 'TIDAK_ADA_CCTV'}
                                          className={`w-full py-0.5 text-[11px] font-mono text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none disabled:text-stone-400 ${
                                            isOver
                                              ? 'font-extrabold text-red-700'
                                              : isUnder
                                              ? 'font-bold text-amber-800'
                                              : ''
                                          }`}
                                        />
                                      </td>
                                    );
                                  })}

                                  {/* ? (Selisih max CCTV - Manifest - Transit) */}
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
                                      data-row-id={row.localId}
                                      data-col="tanya"
                                      value={calc.tanyaDisplay}
                                      onChange={(e) => updateRow(row.localId, { selisihTanya: e.target.value })}
                                      onKeyDown={(e) => handleCellKeyDown(e, row.localId, 'tanya')}
                                      className="w-full py-0.5 text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                                    />
                                  </td>

                                  {/* KETERANGAN (Google Sheets corner triangle & floating note popup) */}
                                  <td
                                    ref={(el) => {
                                      ketCellRefs.current[row.localId] = el;
                                    }}
                                    onMouseEnter={(e) => {
                                      if (
                                        (row.catatan.trim() !== '' || row.jumlahNumpangTransit.trim() !== '') &&
                                        notePopup?.localId !== row.localId
                                      ) {
                                        const pos = computePopupPos(
                                          e.currentTarget.getBoundingClientRect(),
                                          260,
                                          140
                                        );
                                        setHoverNote({ localId: row.localId, ...pos });
                                      }
                                    }}
                                    onMouseLeave={() => {
                                      setHoverNote((prev) => (prev?.localId === row.localId ? null : prev));
                                    }}
                                    className={`relative group border px-1 py-0.5 bg-white align-middle ${
                                      notePopup?.localId === row.localId
                                        ? 'border-blue-600 ring-2 ring-blue-500/40 z-10'
                                        : 'border-stone-300'
                                    }`}
                                  >
                                    <div className="flex items-center gap-0.5 h-6">
                                      <select
                                        value={row.statusReport}
                                        onChange={(e) =>
                                          handleStatusChange(row, e.target.value as StatusReportPenumpang)
                                        }
                                        className={`no-print w-full h-5 rounded-full border px-1.5 text-[9.5px] font-bold text-center cursor-pointer focus:outline-none ${ketOpt.pillClass}`}
                                      >
                                        {KETERANGAN_OPTIONS.map((o) => (
                                          <option
                                            key={o.value}
                                            value={o.value}
                                            className="bg-white text-stone-900 font-medium"
                                          >
                                            {o.label}
                                          </option>
                                        ))}
                                      </select>
                                      <span
                                        className={`print-only w-full rounded-full border px-1.5 py-0.5 text-[7.5px] font-bold text-center leading-tight whitespace-nowrap ${ketOpt.pillClass}`}
                                      >
                                        {ketOpt.label}
                                      </span>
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
                                        <StickyNote className="h-3 w-3" />
                                      </button>
                                    </div>
                                    {(row.catatan.trim() !== '' || row.jumlahNumpangTransit.trim() !== '') && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openNotePopupFor(row.localId, ketCellRefs.current[row.localId])
                                        }
                                        aria-label="Buka catatan sel"
                                        className={`absolute top-0 right-0 w-0 h-0 border-t-[9px] border-l-[9px] border-l-transparent cursor-pointer ${
                                          row.statusReport === 'NUMPANG_TRANSIT' &&
                                          calc.maxCctv !== null &&
                                          calc.manifest !== null &&
                                          calc.autoTanya !== 0
                                            ? 'border-t-red-600'
                                            : 'border-t-stone-900'
                                        }`}
                                      />
                                    )}
                                  </td>

                                  {/* JUMLAH AKHIR */}
                                  <td className="border border-stone-300 p-0.5 bg-white">
                                    <input
                                      type="number"
                                      min={0}
                                      data-row-id={row.localId}
                                      data-col="akhir"
                                      value={
                                        row.jumlahAkhir !== ''
                                          ? row.jumlahAkhir
                                          : calc.akhirNum !== null
                                          ? String(calc.akhirNum)
                                          : ''
                                      }
                                      onChange={(e) => updateRow(row.localId, { jumlahAkhir: e.target.value })}
                                      onKeyDown={(e) => handleCellKeyDown(e, row.localId, 'akhir')}
                                      className="w-full py-0.5 text-[11px] font-mono font-extrabold text-center bg-transparent focus:bg-tam-gold-soft/60 focus:outline-none"
                                    />
                                  </td>

                                  {/* BUKTI CEK (PDF per armada) */}
                                  <td className="border border-stone-300 p-0.5 bg-white text-center align-middle">
                                    <button
                                      type="button"
                                      onClick={() => setBuktiCekModalLocalId(row.localId)}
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
                                          <span>
                                            {row.buktiCekFiles.length > 1
                                              ? `PDF (${row.buktiCekFiles.length})`
                                              : 'PDF'}
                                          </span>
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
                                  <td className="border border-stone-300 px-0.5 py-0.5 text-center bg-white no-print">
                                    <div className="inline-flex items-center gap-0.5">
                                      {row.id && hasPermission('report.escalate') && (
                                        row.pelanggaran ? (
                                          <span
                                            title={`Sudah dieskalasi: ${row.pelanggaran.nomorLaporan}`}
                                            className="p-0.5 text-emerald-600"
                                          >
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                          </span>
                                        ) : row.isBackupArmada ? (
                                          <span
                                            title="Armada backup tidak terdaftar di Master Armada — catat manual di Rekap Pelanggaran"
                                            className="p-0.5 text-stone-300 cursor-not-allowed"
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
                                                nomorReport: `DS-AKAP-${tanggal}`,
                                                jenisTrayek: 'AKAP',
                                                tanggalPerjalanan: tanggal,
                                                jamKeberangkatan: row.jamKeberangkatan,
                                                armadaId: arm.id,
                                                trayekId: arm.trayekId,
                                                namaSopir: row.namaSopir,
                                                picMonitoringNama: '',
                                                totalLoket: calc.manifest || 0,
                                                totalManifest: calc.manifest || 0,
                                                totalCctv: calc.maxCctv || 0,
                                                selisihCctvManifest: calc.autoTanya ?? 0,
                                                selisihManifestLoket: 0,
                                                selisihCctvLoket: calc.autoTanya ?? 0,
                                                tingkatAnomali: 'INDIKASI_PELANGGARAN',
                                                statusReport: row.statusReport,
                                                isFinal: false,
                                                armada: arm,
                                                trayek: arm.trayek,
                                                titiks: [],
                                              });
                                            }}
                                            title="Buat Rekap Pelanggaran"
                                            className="p-0.5 text-red-600 hover:bg-red-50 rounded"
                                          >
                                            <ShieldAlert className="h-3.5 w-3.5" />
                                          </button>
                                        )
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => duplicateRow(row)}
                                        title="Duplikat baris"
                                        className="p-0.5 text-tam-bronze hover:bg-tam-gold-soft rounded"
                                      >
                                        <Copy className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteRow(row)}
                                        title="Hapus baris"
                                        className="p-0.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </React.Fragment>
                        );
                      })}

                      {/* Orange Subtotal Row per Seri */}
                      <tr className="bg-orange-200/90 text-stone-900 font-extrabold text-[11px]">
                        <td
                          colSpan={13}
                          className="border border-stone-400/80 px-3 py-1 text-right uppercase tracking-wide"
                        >
                          Subtotal {sec.title}
                        </td>
                        <td className="border border-stone-400/80 px-1 py-1 text-center font-mono text-xs">
                          {secSubtotal}
                        </td>
                        <td className="border border-stone-400/80 bg-orange-100/70" />
                        <td className="border border-stone-400/80 bg-orange-100/70 no-print" />
                      </tr>
                    </React.Fragment>
                  );
                })
              )}
            </tbody>

            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-tam-brown-900 text-tam-gold-light font-extrabold text-xs">
                  <td colSpan={4} className="border border-tam-brown-800 px-3 py-2 uppercase tracking-wide">
                    Grand Total AKAP ({summary.totalTrip} Trip Aktif)
                  </td>
                  <td className="border border-tam-brown-800 px-1 py-2 text-center font-mono text-sm">
                    {summary.totalManifest}
                  </td>
                  <td
                    colSpan={8}
                    className="border border-tam-brown-800 px-3 py-2 text-right uppercase text-[10px] tracking-wider"
                  >
                    Grand Total Jumlah Akhir Penumpang AKAP
                  </td>
                  <td className="border border-tam-brown-800 bg-tam-gold text-tam-brown-950 px-1 py-2 text-center font-mono text-sm">
                    {summary.totalAkhir}
                  </td>
                  <td className="border border-tam-brown-800" />
                  <td className="border border-tam-brown-800 no-print" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>

      {/* Bottom Panels: Ringkasan + CATATAN Lokasi Pengecekan */}
      <div className={`grid grid-cols-1 ${showLegend ? 'xl:grid-cols-12' : ''} gap-4`}>
        <Card className={`p-0 overflow-hidden ${showLegend ? 'xl:col-span-4' : ''}`}>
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
                  <td
                    className={`px-3 py-2 text-center font-mono font-extrabold w-20 ${
                      s.val > 0 ? 'bg-amber-100 text-red-700' : 'text-stone-700'
                    }`}
                  >
                    {s.val}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {showLegend && (
          <Card className="p-0 overflow-hidden xl:col-span-8">
            <div className="bg-orange-200/90 px-3 py-1.5 flex items-center justify-between border-b border-stone-300">
              <span className="text-xs font-extrabold uppercase text-stone-900">
                Catatan — Kode &amp; Lokasi Pengecekan CCTV AKAP
              </span>
              <span className="text-[10px] font-semibold text-stone-700">15 Titik Acuan</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-orange-100/90 text-stone-900 font-extrabold uppercase text-[10px]">
                    <th className="border-b border-r border-stone-300 px-2.5 py-1 text-left w-24">Kode</th>
                    <th className="border-b border-r border-stone-300 px-2.5 py-1 text-left w-44">Keterangan</th>
                    <th className="border-b border-stone-300 px-2.5 py-1 text-left">Lokasi Pengecekan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {AKAP_CHECKPOINT_LEGEND.map((item) => (
                    <tr key={item.kode} className="hover:bg-tam-gold-soft/30">
                      <td className="border-r border-stone-200 px-2.5 py-1 font-mono font-extrabold text-tam-brown-900 bg-stone-50/70">
                        {item.kode}
                      </td>
                      <td className="border-r border-stone-200 px-2.5 py-1 font-semibold text-stone-800">
                        {item.keterangan}
                      </td>
                      <td className="px-2.5 py-1 text-stone-600">{item.lokasi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      {/* Hover Preview Note */}
      {hoverNote && (() => {
        const hRow = rows.find((r) => r.localId === hoverNote.localId);
        if (!hRow) return null;
        const hCalc = computeAkapPreview(hRow);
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
                {hCalc.maxCctv !== null && hCalc.manifest !== null && (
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
        const aCalc = computeAkapPreview(aRow);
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
                    : `Catatan (${aRow.arahRute})`}
                </div>
                <div className="text-[10px] text-tam-gold-light/80">
                  {isTransit ? 'Rincian Numpang & Transit' : 'Catatan Keterangan'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotePopup(null)}
                className="p-1 rounded hover:bg-white/10 text-white"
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
                        updateRow(aRow.localId, { jumlahNumpangTransit: e.target.value, selisihTanya: '' })
                      }
                      className="w-16 rounded border border-blue-300 bg-white px-2 py-0.5 text-xs font-mono font-extrabold text-center text-blue-950 focus:outline-none"
                    />
                  </div>
                  {aCalc.maxCctv !== null && aCalc.manifest !== null && (
                    <div
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-center border ${
                        aCalc.autoTanya === 0
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {aCalc.autoTanya === 0
                        ? `✓ Sinkron CCTV (Man ${aCalc.manifest} + Nmp ${aCalc.transitCount} = Max ${aCalc.maxCctv})`
                        : `Selisih ${aCalc.autoTanya && aCalc.autoTanya > 0 ? `+${aCalc.autoTanya}` : aCalc.autoTanya} dg CCTV`}
                    </div>
                  )}
                </>
              )}
              <div className="flex items-center justify-between pt-1.5 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() =>
                    updateRow(aRow.localId, {
                      catatan: '',
                      ...(isTransit ? { jumlahNumpangTransit: '', selisihTanya: '' } : {}),
                    })
                  }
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

      {/* Modal Tambah / Edit Armada Backup AKAP */}
      <Modal
        open={Boolean(backupModal)}
        onClose={() => setBackupModal(null)}
        title={backupModal?.targetLocalId ? 'Edit Armada Backup AKAP' : 'Tambah Armada Backup AKAP'}
        subtitle="Hanya masuk ke Report Penumpang & Okupansi — TIDAK tersimpan di Master Data Armada."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setBackupModal(null)}>
              Batal
            </Button>
            <Button variant="gold" type="submit" form="form-akap-backup">
              {backupModal?.targetLocalId ? 'Terapkan Perubahan' : 'Tambahkan ke Sheet'}
            </Button>
          </>
        }
      >
        {backupModal && (
          <form id="form-akap-backup" onSubmit={handleSaveBackupModal} className="space-y-3.5">
            <div className="rounded-lg border border-violet-200 bg-violet-50/80 px-3 py-2 text-[11px] text-violet-900">
              Pilih Seri dan Arah Rute yang dijalankan bus cadangan/pariwisata ini. Seluruh 6 titik pemeriksaan akan otomatis mengikuti rute terpilih.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="tam-label">Seri AKAP</label>
                <select
                  value={backupModal.seriGroupId}
                  onChange={(e) => {
                    const sec = sections.find((s) => s.id === e.target.value) || sections[0];
                    setBackupModal({
                      ...backupModal,
                      seriGroupId: sec.id,
                      seriKode: sec.seriKode,
                      arahRute: sec.directions[0].arahRute,
                    });
                  }}
                  className="tam-input"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>{s.title}</option>
                  ))}
                </select>
              </div>
              {modalSection.allowedSeriCodes.length > 1 && (
                <div>
                  <label className="tam-label">Sub-Seri / Kelas Bus</label>
                  <select
                    value={backupModal.seriKode}
                    onChange={(e) => setBackupModal({ ...backupModal, seriKode: e.target.value })}
                    className="tam-input"
                  >
                    {modalSection.allowedSeriCodes.map((code) => {
                      const kl = kelasByCode.get(normalizeSeriCode(code));
                      return (
                        <option key={code} value={code}>
                          {code}{kl?.kategoriKelas ? ` — ${kl.kategoriKelas}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
              <div>
                <label className="tam-label">Arah / Rute</label>
                <select
                  value={backupModal.arahRute}
                  onChange={(e) => setBackupModal({ ...backupModal, arahRute: e.target.value })}
                  className="tam-input"
                >
                  {modalSection.directions.map((d) => (
                    <option key={d.arahRute} value={d.arahRute}>{d.arahRute}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="tam-label">Plat Nomor *</label>
                <input
                  className="tam-input"
                  placeholder="BM 7999 XX"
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
                <label className="tam-label">Nama Crew / Sopir</label>
                <input
                  className="tam-input"
                  list="tam-akap-driver-suggestions"
                  placeholder="Nama crew bertugas"
                  value={backupModal.namaSopir}
                  onChange={(e) => setBackupModal({ ...backupModal, namaSopir: e.target.value })}
                />
              </div>
              <div>
                <label className="tam-label">Jam Keberangkatan</label>
                <input
                  className="tam-input"
                  placeholder="10.00"
                  value={backupModal.jamKeberangkatan}
                  onChange={(e) => setBackupModal({ ...backupModal, jamKeberangkatan: e.target.value })}
                />
              </div>
            </div>
          </form>
        )}
      </Modal>
      {/* Modal PDF Bukti Pengecekan per Armada AKAP */}
      <ReportDocModal
        open={Boolean(activeBuktiCekRow)}
        onClose={() => setBuktiCekModalLocalId(null)}
        mode="BUKTI_CEK"
        subtitle={
          activeBuktiCekRow
            ? `${
                activeBuktiCekRow.isBackupArmada
                  ? activeBuktiCekRow.backupArmadaLabel || 'Armada Backup'
                  : (() => {
                      const arm = activeBuktiCekRow.armadaId
                        ? armadas.find((a) => a.id === Number(activeBuktiCekRow.armadaId))
                        : undefined;
                      return arm ? `${arm.platNomor} - ${arm.namaArmada}` : 'Armada belum dipilih';
                    })()
              } · ${activeBuktiCekRow.arahRute} · ${activeBuktiCekRow.jamKeberangkatan} WIB · ${formatIndoDayHeader(tanggal)}`
            : ''
        }
        reportId={activeBuktiCekRow?.id}
        hasArmada={Boolean(
          activeBuktiCekRow &&
            (activeBuktiCekRow.armadaId !== '' ||
              (activeBuktiCekRow.isBackupArmada && (activeBuktiCekRow.backupArmadaLabel || '').trim() !== ''))
        )}
        files={activeBuktiCekRow ? activeBuktiCekRow.buktiCekFiles : []}
        canEdit={hasPermission('report.update')}
        onEnsureSavedReportId={handleEnsureSavedAkapReportId}
        onUploaded={handleBuktiCekUploaded}
        onDeleted={handleBuktiCekDeleted}
      />
    </div>
  );
});
ReportPenumpangAkapGrid.displayName = 'ReportPenumpangAkapGrid';
