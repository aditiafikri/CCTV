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
}

export interface AkapSeriSectionConfig {
  id: string;
  title: string;
  seriKode: string;
  allowedSeriCodes: string[];
  accentClass: string;
  directions: AkapDirectionConfig[];
}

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

function normalizeRouteKey(raw: string): string {
  return raw.toUpperCase().replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim();
}

export function findSectionForRoute(arahRute: string): AkapSeriSectionConfig {
  const norm = normalizeRouteKey(arahRute);
  for (const sec of AKAP_SERI_SECTIONS) {
    if (sec.directions.some((d) => normalizeRouteKey(d.arahRute) === norm)) {
      return sec;
    }
  }
  const compact = norm.replace(/\s+/g, '');
  if (compact.includes('SUKABUMI')) return AKAP_SERI_SECTIONS[1];
  if (compact.includes('MEDAN')) return AKAP_SERI_SECTIONS[2];
  if (compact.includes('LIMBANANG') || compact.includes('KLARI')) return AKAP_SERI_SECTIONS[3];
  if (compact.includes('LUBUKBASUNG') || compact.includes('BOGOR')) return AKAP_SERI_SECTIONS[4];
  return AKAP_SERI_SECTIONS[0];
}

export function findDirectionConfig(arahRute: string): AkapDirectionConfig {
  const norm = normalizeRouteKey(arahRute);
  for (const sec of AKAP_SERI_SECTIONS) {
    const match = sec.directions.find((d) => normalizeRouteKey(d.arahRute) === norm);
    if (match) return match;
  }
  const sec = findSectionForRoute(arahRute);
  return sec.directions[0];
}
