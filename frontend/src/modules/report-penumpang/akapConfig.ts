import type { KatalogKelas } from '@/types';

export interface AkapCheckpointLegendItem {
  kode: string;
  keterangan: string;
  lokasi: string;
}

export interface AkapDirectionConfig {
  arahRute: string;
  checkpoints: string[];
  defaultTimes: string[];
  pillClass: string;
  pillHex?: string;
}

export interface AkapSeriSectionConfig {
  id: string;
  title: string;
  seriKode: string;
  allowedSeriCodes: string[];
  accentClass: string;
  accentHex?: string;
  directions: AkapDirectionConfig[];
}

export const AKAP_CHECKPOINT_PRESETS: {
  id: string;
  label: string;
  checkpoints: string[];
}[] = [
  {
    id: 'JAWA_PKU',
    label: 'Jawa ↔ Pekanbaru (JKT–MERAK–ITERA–PLM–JMB–RIAU)',
    checkpoints: ['JKT', 'MERAK', 'ITERA', 'PLM', 'JMB', 'RIAU'],
  },
  {
    id: 'MEDAN_PKU',
    label: 'Medan ↔ Pekanbaru (MEDAN–TB TGG–UL MDN–BGN BTU–DURI–PKU)',
    checkpoints: ['MEDAN', 'TB TGG', 'UL MDN', 'BGN BTU', 'DURI', 'PKU'],
  },
  {
    id: 'JAWA_SUMBAR',
    label: 'Jawa ↔ Sumbar (JKT–MERAK–LMP–JMB–DMRY–SMR)',
    checkpoints: ['JKT', 'MERAK', 'LMP', 'JMB', 'DMRY', 'SMR'],
  },
];

export function normalizeSeriCode(code?: string | null): string {
  return (code || '').toUpperCase().replace(/\s+/g, ' ').trim();
}

export const AKAP_CHECKPOINT_LEGEND: AkapCheckpointLegendItem[] = [
  { kode: 'RIAU', keterangan: 'RIAU', lokasi: 'DICEK SEBELUM / SESUDAH RM JAPURA, INHU' },
  { kode: 'JMB', keterangan: 'JAMBI', lokasi: 'DICEK SEBELUM / SESUDAH RM PIJOAN' },
  { kode: 'PLM', keterangan: 'PALEMBANG', lokasi: 'DICEK SEBELUM / SESUDAH POOL PALEMBANG' },
  { kode: 'LMP', keterangan: 'LAMPUNG', lokasi: 'DICEK SEBELUM / SESUDAH RM INDARUNG (RUTE SUMBAR)' },
  { kode: 'ITERA', keterangan: 'ITERA, KALIANDA', lokasi: 'DICEK SEBELUM / SESUDAH RM KALIANDA (RUTE SERI A, B)' },
  { kode: 'MERAK', keterangan: 'PELABUHAN MERAK', lokasi: 'DICEK SEBELUM / SESUDAH PELABUHAN MERAK (SERANG)' },
  { kode: 'JKT', keterangan: 'JAKARTA', lokasi: 'DICEK SEBELUM / SESUDAH JAKARTA SEKITAR' },
  { kode: 'MEDAN', keterangan: 'MEDAN', lokasi: 'DICEK SEBELUM / SESUDAH MEDAN SEKITAR' },
  { kode: 'TB TGG', keterangan: 'TEBING TINGGI', lokasi: 'DICEK SEBELUM / SESUDAH TEBING TINGGI' },
  { kode: 'UL MDN', keterangan: 'ULAK MEDAN', lokasi: 'DICEK SEBELUM / SESUDAH ULAK MEDAN' },
  { kode: 'BGN BTU', keterangan: 'BAGAN BATU', lokasi: 'DICEK SEBELUM / SESUDAH BAGAN BATU' },
  { kode: 'DURI', keterangan: 'DURI', lokasi: 'DICEK SEBELUM / SESUDAH DURI' },
  { kode: 'DMRY', keterangan: 'DHAMASRAYA', lokasi: 'DICEK SEBELUM / SESUDAH RM. UMEGA (RUTE SUMBAR)' },
  { kode: 'SMR', keterangan: 'SUMATERA BARAT', lokasi: 'DICEK SEBELUM / SESUDAH SUMBAR SEKITAR' },
  { kode: 'PKU', keterangan: 'PEKANBARU', lokasi: 'DICEK SEBELUM / SESUDAH TERMINAL / POOL PEKANBARU' },
];

const LEGEND_MAP = new Map(AKAP_CHECKPOINT_LEGEND.map((item) => [item.kode.toUpperCase(), item]));

export function getCheckpointMeta(kode: string): AkapCheckpointLegendItem {
  const norm = kode.trim().toUpperCase();
  if (norm === 'MDN') return LEGEND_MAP.get('MEDAN')!;
  if (norm === 'SMB') return LEGEND_MAP.get('SMR')!;
  return (
    LEGEND_MAP.get(norm) || {
      kode: norm,
      keterangan: norm,
      lokasi: `Titik pengecekan CCTV ${norm}`,
    }
  );
}

export const AKAP_SERI_SECTIONS: AkapSeriSectionConfig[] = [
  {
    id: 'SERI_A',
    title: 'AKAP SERI A (BANDUNG)',
    seriKode: 'SERI A',
    allowedSeriCodes: ['SERI A', 'SERI A1'],
    accentClass: 'bg-emerald-700',
    directions: [
      {
        arahRute: 'BANDUNG - PKU',
        checkpoints: ['JKT', 'MERAK', 'ITERA', 'PLM', 'JMB', 'RIAU'],
        defaultTimes: ['10.00', '14.00'],
        pillClass: 'bg-emerald-700 text-white border-emerald-800 hover:bg-emerald-800',
      },
      {
        arahRute: 'PKU - BANDUNG',
        checkpoints: ['RIAU', 'JMB', 'PLM', 'ITERA', 'MERAK', 'JKT'],
        defaultTimes: ['20.00', '20.00'],
        pillClass: 'bg-emerald-700 text-white border-emerald-800 hover:bg-emerald-800',
      },
    ],
  },
  {
    id: 'SERI_B',
    title: 'AKAP SERI B (SUKABUMI)',
    seriKode: 'SERI B',
    allowedSeriCodes: ['SERI B'],
    accentClass: 'bg-amber-400',
    directions: [
      {
        arahRute: 'SUKABUMI - PKU',
        checkpoints: ['JKT', 'MERAK', 'ITERA', 'PLM', 'JMB', 'RIAU'],
        defaultTimes: ['24.00'],
        pillClass: 'bg-amber-200 text-amber-950 border-amber-400 hover:bg-amber-300',
      },
      {
        arahRute: 'PKU - SUKABUMI',
        checkpoints: ['RIAU', 'JMB', 'PLM', 'ITERA', 'MERAK', 'JKT'],
        defaultTimes: ['14.00'],
        pillClass: 'bg-amber-200 text-amber-950 border-amber-400 hover:bg-amber-300',
      },
    ],
  },
  {
    id: 'SERI_F',
    title: 'AKAP SERI F (MEDAN)',
    seriKode: 'SERI F',
    allowedSeriCodes: ['SERI F', 'SERI F1'],
    accentClass: 'bg-blue-700',
    directions: [
      {
        arahRute: 'MEDAN - PKU',
        checkpoints: ['MEDAN', 'TB TGG', 'UL MDN', 'BGN BTU', 'DURI', 'PKU'],
        defaultTimes: ['19.30'],
        pillClass: 'bg-blue-700 text-white border-blue-800 hover:bg-blue-800',
      },
      {
        arahRute: 'PKU - MEDAN',
        checkpoints: ['PKU', 'DURI', 'BGN BTU', 'UL MDN', 'TB TGG', 'MEDAN'],
        defaultTimes: ['19.30'],
        pillClass: 'bg-blue-700 text-white border-blue-800 hover:bg-blue-800',
      },
    ],
  },
  {
    id: 'SERI_G_LIMBANANG',
    title: 'AKAP SERI G (LIMBANANG)',
    seriKode: 'SERI G',
    allowedSeriCodes: ['SERI G'],
    accentClass: 'bg-purple-700',
    directions: [
      {
        arahRute: 'KLARI - LIMBANANG',
        checkpoints: ['JKT', 'MERAK', 'LMP', 'JMB', 'DMRY', 'SMR'],
        defaultTimes: ['06.00'],
        pillClass: 'bg-purple-700 text-white border-purple-800 hover:bg-purple-800',
      },
      {
        arahRute: 'LIMBANANG - KLARI',
        checkpoints: ['SMR', 'DMRY', 'JMB', 'LMP', 'MERAK', 'JKT'],
        defaultTimes: ['06.00'],
        pillClass: 'bg-purple-700 text-white border-purple-800 hover:bg-purple-800',
      },
    ],
  },
  {
    id: 'SERI_G_BOGOR',
    title: 'AKAP SERI H (BOGOR - LUBUK BASUNG)',
    seriKode: 'SERI H',
    allowedSeriCodes: ['SERI H'],
    accentClass: 'bg-red-700',
    directions: [
      {
        arahRute: 'BOGOR - LUBUK BASUNG',
        checkpoints: ['JKT', 'MERAK', 'LMP', 'JMB', 'DMRY', 'SMR'],
        defaultTimes: ['06.00'],
        pillClass: 'bg-red-700 text-white border-red-800 hover:bg-red-800',
      },
      {
        arahRute: 'LUBUK BASUNG - BOGOR',
        checkpoints: ['SMR', 'DMRY', 'JMB', 'LMP', 'MERAK', 'JKT'],
        defaultTimes: ['06.00'],
        pillClass: 'bg-red-700 text-white border-red-800 hover:bg-red-800',
      },
    ],
  },
];

function parseTimesList(raw?: string | null): string[] {
  const list = (raw || '')
    .split(',')
    .map((s) => s.trim().replace(':', '.'))
    .filter(Boolean);
  return list.length > 0 ? list : ['06.00'];
}

function cleanCheckpoints(raw?: string[]): string[] {
  if (!raw || raw.length !== 6) return [...AKAP_CHECKPOINT_PRESETS[0].checkpoints];
  return raw.map((c, idx) => c.trim().toUpperCase() || AKAP_CHECKPOINT_PRESETS[0].checkpoints[idx]);
}

function applyCustomConfigToSection(
  sec: AkapSeriSectionConfig,
  k: KatalogKelas
): AkapSeriSectionConfig {
  const cfg = k.akapConfig;
  if (!cfg) return sec;
  const kotaA = (cfg.kotaA || '').trim().toUpperCase();
  const kotaB = (cfg.kotaB || '').trim().toUpperCase();
  const hasCities = Boolean(kotaA && kotaB);
  const hasCheckpoints = Array.isArray(cfg.checkpoints) && cfg.checkpoints.length === 6;
  const cp = hasCheckpoints ? cleanCheckpoints(cfg.checkpoints) : sec.directions[0].checkpoints;
  const cpRev = [...cp].reverse();
  const timesA = cfg.jamBerangkat?.trim() ? parseTimesList(cfg.jamBerangkat) : sec.directions[0].defaultTimes;
  const timesB = cfg.jamPulang?.trim() ? parseTimesList(cfg.jamPulang) : sec.directions[1].defaultTimes;

  return {
    ...sec,
    title: hasCities ? `AKAP ${k.kodeSeri} (${kotaA} - ${kotaB})` : sec.title,
    accentHex: k.warnaBadge || sec.accentHex,
    directions: [
      {
        ...sec.directions[0],
        arahRute: hasCities ? `${kotaA} - ${kotaB}` : sec.directions[0].arahRute,
        checkpoints: cp,
        defaultTimes: timesA,
      },
      {
        ...sec.directions[1],
        arahRute: hasCities ? `${kotaB} - ${kotaA}` : sec.directions[1].arahRute,
        checkpoints: hasCheckpoints ? cpRev : sec.directions[1].checkpoints,
        defaultTimes: timesB,
      },
    ],
  };
}

/**
 * Bangun daftar seksi AKAP secara dinamis dari Katalog Kelas AKAP di database.
 * - Seksi bawaan (A/A1, B, F/F1, G, H) tetap mengikuti preset rute & titiknya.
 * - Seri bawaan yang dinonaktifkan/dihapus dari katalog otomatis disembunyikan.
 * - Seri baru di katalog otomatis masuk sebagai seksi baru (atau digabung ke seri induk bila dipilih / berpola sub-varian seperti SERI B1).
 */
export function buildAkapSeriSections(katalogKelas: KatalogKelas[]): AkapSeriSectionConfig[] {
  if (!katalogKelas || katalogKelas.length === 0) {
    return AKAP_SERI_SECTIONS;
  }

  const activeItems = katalogKelas.filter((k) => k.isActive !== false);
  const activeByCode = new Map<string, KatalogKelas>();
  for (const k of activeItems) {
    activeByCode.set(normalizeSeriCode(k.kodeSeri), k);
  }

  const claimedCodes = new Set<string>();
  const built: AkapSeriSectionConfig[] = [];

  // 1. Proses seksi bawaan yang masih punya minimal 1 seri aktif di katalog
  for (const baseSec of AKAP_SERI_SECTIONS) {
    const activeAllowed = baseSec.allowedSeriCodes.filter((code) =>
      activeByCode.has(normalizeSeriCode(code))
    );
    if (activeAllowed.length === 0) continue;

    activeAllowed.forEach((code) => claimedCodes.add(normalizeSeriCode(code)));
    const primaryItem = activeByCode.get(normalizeSeriCode(baseSec.seriKode));
    const cloned: AkapSeriSectionConfig = {
      ...baseSec,
      allowedSeriCodes: [...activeAllowed],
      directions: baseSec.directions.map((d) => ({ ...d, checkpoints: [...d.checkpoints], defaultTimes: [...d.defaultTimes] })),
    };

    built.push(primaryItem?.akapConfig ? applyCustomConfigToSection(cloned, primaryItem) : cloned);
  }

  // 2. Proses seri aktif baru yang belum masuk ke seksi bawaan
  const extraItems = activeItems.filter((k) => !claimedCodes.has(normalizeSeriCode(k.kodeSeri)));
  const mergeCandidates: KatalogKelas[] = [];

  for (const k of extraItems) {
    const normCode = normalizeSeriCode(k.kodeSeri);
    const mergeTargetRaw = k.akapConfig?.gabungKeSeri?.trim();
    const isExplicitNew = mergeTargetRaw === '__NEW__';
    const isExplicitMerge = Boolean(mergeTargetRaw && !isExplicitNew);

    if (isExplicitMerge) {
      mergeCandidates.push(k);
      continue;
    }

    // Auto-deteksi sub-varian (contoh: SERI B1 -> induk SERI B) bila tidak diset "__NEW__"
    if (!isExplicitNew && /\d+$/.test(normCode)) {
      const parentCode = normCode.replace(/\d+$/, '').trim();
      const parentSec = built.find(
        (s) =>
          normalizeSeriCode(s.seriKode) === parentCode ||
          s.allowedSeriCodes.some((c) => normalizeSeriCode(c) === parentCode)
      );
      if (parentSec) {
        if (!parentSec.allowedSeriCodes.some((c) => normalizeSeriCode(c) === normCode)) {
          parentSec.allowedSeriCodes.push(k.kodeSeri);
        }
        claimedCodes.add(normCode);
        continue;
      }
    }

    const cfg = k.akapConfig;
    const kotaA = (cfg?.kotaA || '').trim().toUpperCase();
    const kotaB = (cfg?.kotaB || '').trim().toUpperCase();
    const hasCities = Boolean(kotaA && kotaB);
    const cp = cleanCheckpoints(cfg?.checkpoints);
    const cpRev = [...cp].reverse();
    const color = k.warnaBadge || '#9A6B3F';

    built.push({
      id: `SERI_CUSTOM_${normCode.replace(/[^A-Z0-9]+/g, '_')}`,
      title: hasCities
        ? `AKAP ${k.kodeSeri} (${kotaA} - ${kotaB})`
        : `AKAP ${k.kodeSeri} (${k.kategoriKelas.toUpperCase()})`,
      seriKode: k.kodeSeri,
      allowedSeriCodes: [k.kodeSeri],
      accentClass: 'bg-tam-bronze',
      accentHex: color,
      directions: [
        {
          arahRute: hasCities ? `${kotaA} - ${kotaB}` : `${k.kodeSeri} - BERANGKAT`,
          checkpoints: cp,
          defaultTimes: parseTimesList(cfg?.jamBerangkat),
          pillClass: 'text-white hover:brightness-95',
          pillHex: color,
        },
        {
          arahRute: hasCities ? `${kotaB} - ${kotaA}` : `${k.kodeSeri} - PULANG`,
          checkpoints: cpRev,
          defaultTimes: parseTimesList(cfg?.jamPulang),
          pillClass: 'text-white hover:brightness-95',
          pillHex: color,
        },
      ],
    });
    claimedCodes.add(normCode);
  }

  // 3. Terapkan penggabungan eksplisit (gabungKeSeri) ke seksi induk
  for (const k of mergeCandidates) {
    const normCode = normalizeSeriCode(k.kodeSeri);
    const targetNorm = normalizeSeriCode(k.akapConfig?.gabungKeSeri);
    const parentSec = built.find(
      (s) =>
        normalizeSeriCode(s.seriKode) === targetNorm ||
        s.allowedSeriCodes.some((c) => normalizeSeriCode(c) === targetNorm)
    );
    if (parentSec) {
      if (!parentSec.allowedSeriCodes.some((c) => normalizeSeriCode(c) === normCode)) {
        parentSec.allowedSeriCodes.push(k.kodeSeri);
      }
    } else {
      const cfg = k.akapConfig;
      const kotaA = (cfg?.kotaA || '').trim().toUpperCase();
      const kotaB = (cfg?.kotaB || '').trim().toUpperCase();
      const hasCities = Boolean(kotaA && kotaB);
      const cp = cleanCheckpoints(cfg?.checkpoints);
      const color = k.warnaBadge || '#9A6B3F';
      built.push({
        id: `SERI_CUSTOM_${normCode.replace(/[^A-Z0-9]+/g, '_')}`,
        title: hasCities
          ? `AKAP ${k.kodeSeri} (${kotaA} - ${kotaB})`
          : `AKAP ${k.kodeSeri} (${k.kategoriKelas.toUpperCase()})`,
        seriKode: k.kodeSeri,
        allowedSeriCodes: [k.kodeSeri],
        accentClass: 'bg-tam-bronze',
        accentHex: color,
        directions: [
          {
            arahRute: hasCities ? `${kotaA} - ${kotaB}` : `${k.kodeSeri} - BERANGKAT`,
            checkpoints: cp,
            defaultTimes: parseTimesList(cfg?.jamBerangkat),
            pillClass: 'text-white hover:brightness-95',
            pillHex: color,
          },
          {
            arahRute: hasCities ? `${kotaB} - ${kotaA}` : `${k.kodeSeri} - PULANG`,
            checkpoints: [...cp].reverse(),
            defaultTimes: parseTimesList(cfg?.jamPulang),
            pillClass: 'text-white hover:brightness-95',
            pillHex: color,
          },
        ],
      });
    }
  }

  return built.length > 0 ? built : AKAP_SERI_SECTIONS;
}

function normalizeRouteKey(raw: string): string {
  return raw.toUpperCase().replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim();
}

export function findSectionForRoute(
  arahRute: string,
  sections: AkapSeriSectionConfig[] = AKAP_SERI_SECTIONS,
  seriKodeHint?: string | null
): AkapSeriSectionConfig {
  const norm = normalizeRouteKey(arahRute);
  for (const sec of sections) {
    if (sec.directions.some((d) => normalizeRouteKey(d.arahRute) === norm)) {
      return sec;
    }
  }

  if (seriKodeHint) {
    const normSeri = normalizeSeriCode(seriKodeHint);
    const bySeri = sections.find(
      (sec) =>
        normalizeSeriCode(sec.seriKode) === normSeri ||
        sec.allowedSeriCodes.some((c) => normalizeSeriCode(c) === normSeri)
    );
    if (bySeri) return bySeri;
  }

  const compact = norm.replace(/\s+/g, '');
  const findById = (id: string) => sections.find((s) => s.id === id);
  if (compact.includes('SUKABUMI')) return findById('SERI_B') || sections[0];
  if (compact.includes('MEDAN')) return findById('SERI_F') || sections[0];
  if (compact.includes('LIMBANANG') || compact.includes('KLARI')) return findById('SERI_G_LIMBANANG') || sections[0];
  if (compact.includes('LUBUKBASUNG') || compact.includes('BOGOR')) return findById('SERI_G_BOGOR') || sections[0];
  return sections[0];
}

export function findDirectionConfig(
  arahRute: string,
  sections: AkapSeriSectionConfig[] = AKAP_SERI_SECTIONS,
  seriKodeHint?: string | null
): AkapDirectionConfig {
  const norm = normalizeRouteKey(arahRute);
  for (const sec of sections) {
    const match = sec.directions.find((d) => normalizeRouteKey(d.arahRute) === norm);
    if (match) return match;
  }
  const sec = findSectionForRoute(arahRute, sections, seriKodeHint);
  return sec.directions[0];
}
