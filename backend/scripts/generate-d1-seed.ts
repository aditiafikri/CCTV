import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../src/utils/password';

function esc(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (typeof val === 'number') return String(val);
  const str = String(val).replace(/'/g, "''");
  return `'${str}'`;
}

async function main() {
  const now = new Date().toISOString();
  const lines: string[] = [
    '-- Seed Data Awal Cloudflare D1 — Sistem Monitoring CCTV Armada PO TAM',
    '-- Dibangkitkan otomatis oleh backend/scripts/generate-d1-seed.ts',
    '-- Aman dijalankan ulang (idempotent: INSERT OR IGNORE).',
    '-- Password default semua akun: Tam@2026! (hash PBKDF2-SHA256 aman untuk Workers Free).',
    '',
  ];

  // 1. Permissions
  const PERMISSIONS = [
    { id: 1, code: 'dashboard.view', name: 'Lihat Dashboard Monitoring', module: 'dashboard' },
    { id: 2, code: 'armada.view', name: 'Lihat Master Armada', module: 'armada' },
    { id: 3, code: 'armada.create', name: 'Tambah Armada', module: 'armada' },
    { id: 4, code: 'armada.update', name: 'Edit Armada', module: 'armada' },
    { id: 5, code: 'armada.delete', name: 'Hapus Armada', module: 'armada' },
    { id: 6, code: 'armada.import_export', name: 'Import / Export Excel Armada', module: 'armada' },
    { id: 7, code: 'katalog_kelas.view', name: 'Lihat Katalog Kelas AKAP', module: 'katalog_kelas' },
    { id: 8, code: 'katalog_kelas.manage', name: 'Kelola Katalog Kelas AKAP', module: 'katalog_kelas' },
    { id: 9, code: 'trayek.view', name: 'Lihat Master Trayek & Titik', module: 'trayek' },
    { id: 10, code: 'trayek.manage', name: 'Kelola Master Trayek & Titik', module: 'trayek' },
    { id: 11, code: 'report.view', name: 'Lihat Report Penumpang', module: 'report_penumpang' },
    { id: 12, code: 'report.create', name: 'Input Report Penumpang', module: 'report_penumpang' },
    { id: 13, code: 'report.update', name: 'Edit Report Penumpang', module: 'report_penumpang' },
    { id: 14, code: 'report.delete', name: 'Hapus Report Penumpang', module: 'report_penumpang' },
    { id: 15, code: 'report.escalate', name: 'Eskalasi ke Rekap Pelanggaran', module: 'report_penumpang' },
    { id: 16, code: 'maintenance.view', name: 'Lihat Maintenance CCTV', module: 'maintenance_cctv' },
    { id: 17, code: 'maintenance.create', name: 'Tambah Laporan Maintenance', module: 'maintenance_cctv' },
    { id: 18, code: 'maintenance.update', name: 'Update / Verifikasi Maintenance', module: 'maintenance_cctv' },
    { id: 19, code: 'maintenance.archive', name: 'Arsipkan Maintenance', module: 'maintenance_cctv' },
    { id: 20, code: 'maintenance.delete', name: 'Hapus Maintenance', module: 'maintenance_cctv' },
    { id: 21, code: 'pelanggaran.view', name: 'Lihat Rekap Pelanggaran', module: 'pelanggaran' },
    { id: 22, code: 'pelanggaran.create', name: 'Tambah Pelanggaran', module: 'pelanggaran' },
    { id: 23, code: 'pelanggaran.update', name: 'Update Status & Tindak Lanjut', module: 'pelanggaran' },
    { id: 24, code: 'pelanggaran.delete', name: 'Hapus Pelanggaran', module: 'pelanggaran' },
    { id: 25, code: 'bukti.view', name: 'Lihat Bukti CCTV', module: 'bukti_cctv' },
    { id: 26, code: 'bukti.upload', name: 'Upload Bukti CCTV & PDF', module: 'bukti_cctv' },
    { id: 27, code: 'bukti.update', name: 'Edit Bukti & Relasi', module: 'bukti_cctv' },
    { id: 28, code: 'bukti.share', name: 'Kelola Public Share Link', module: 'bukti_cctv' },
    { id: 29, code: 'bukti.delete', name: 'Hapus Bukti CCTV', module: 'bukti_cctv' },
    { id: 30, code: 'okupansi.view', name: 'Lihat Laporan Okupansi', module: 'okupansi' },
    { id: 31, code: 'okupansi.export', name: 'Export Laporan Okupansi', module: 'okupansi' },
    { id: 32, code: 'users.manage', name: 'Kelola Pengguna & Hak Akses', module: 'users' },
    { id: 33, code: 'logs.view', name: 'Lihat Log Aktivitas', module: 'activity_logs' },
    { id: 34, code: 'settings.manage', name: 'Kelola Pengaturan Sistem', module: 'settings' },
  ];

  lines.push('-- 1. Permissions');
  for (const p of PERMISSIONS) {
    lines.push(
      `INSERT OR IGNORE INTO permissions (id, code, name, module, createdAt) VALUES (${p.id}, ${esc(p.code)}, ${esc(p.name)}, ${esc(p.module)}, ${esc(now)});`
    );
  }
  lines.push('');

  // 2. Roles
  const ROLES = [
    { id: 1, code: 'SUPER_ADMIN', name: 'Super Admin', description: 'Akses penuh seluruh modul & konfigurasi sistem' },
    { id: 2, code: 'ADMIN', name: 'Admin Operasional', description: 'Mengelola data armada, report, maintenance, bukti & pelanggaran' },
    { id: 3, code: 'OPERATOR', name: 'Operator Monitoring CCTV', description: 'Input report penumpang, bukti CCTV, dan eskalasi pelanggaran' },
    { id: 4, code: 'PIC_SUPERVISOR', name: 'PIC / Supervisor', description: 'Verifikasi temuan, tindak lanjut pelanggaran & laporan okupansi' },
  ];

  lines.push('-- 2. Roles');
  for (const r of ROLES) {
    lines.push(
      `INSERT OR IGNORE INTO roles (id, code, name, description, isSystem, createdAt, updatedAt) VALUES (${r.id}, ${esc(r.code)}, ${esc(r.name)}, ${esc(r.description)}, 1, ${esc(now)}, ${esc(now)});`
    );
  }
  lines.push('');

  // 3. RolePermissions
  const ROLE_PERMISSION_MAP: Record<string, string[]> = {
    SUPER_ADMIN: PERMISSIONS.map((p) => p.code),
    ADMIN: [
      'dashboard.view',
      'armada.view', 'armada.create', 'armada.update', 'armada.import_export',
      'katalog_kelas.view', 'katalog_kelas.manage',
      'trayek.view', 'trayek.manage',
      'report.view', 'report.create', 'report.update', 'report.delete', 'report.escalate',
      'maintenance.view', 'maintenance.create', 'maintenance.update', 'maintenance.archive',
      'pelanggaran.view', 'pelanggaran.create', 'pelanggaran.update',
      'bukti.view', 'bukti.upload', 'bukti.update', 'bukti.share',
      'okupansi.view', 'okupansi.export',
      'logs.view',
    ],
    OPERATOR: [
      'dashboard.view',
      'armada.view',
      'katalog_kelas.view',
      'trayek.view',
      'report.view', 'report.create', 'report.update', 'report.escalate',
      'maintenance.view', 'maintenance.create',
      'pelanggaran.view',
      'bukti.view', 'bukti.upload', 'bukti.update', 'bukti.share',
      'okupansi.view',
    ],
    PIC_SUPERVISOR: [
      'dashboard.view',
      'armada.view',
      'katalog_kelas.view',
      'trayek.view',
      'report.view', 'report.update', 'report.escalate',
      'maintenance.view', 'maintenance.update', 'maintenance.archive',
      'pelanggaran.view', 'pelanggaran.create', 'pelanggaran.update',
      'bukti.view', 'bukti.share',
      'okupansi.view', 'okupansi.export',
      'logs.view',
    ],
  };

  lines.push('-- 3. Role Permissions');
  const permIdByCode = new Map(PERMISSIONS.map((p) => [p.code, p.id]));
  const roleIdByCode = new Map(ROLES.map((r) => [r.code, r.id]));
  let rpId = 1;
  for (const [roleCode, codes] of Object.entries(ROLE_PERMISSION_MAP)) {
    const roleId = roleIdByCode.get(roleCode)!;
    for (const code of codes) {
      const permId = permIdByCode.get(code);
      if (!permId) continue;
      lines.push(
        `INSERT OR IGNORE INTO role_permissions (id, roleId, permissionId, createdAt) VALUES (${rpId++}, ${roleId}, ${permId}, ${esc(now)});`
      );
    }
  }
  lines.push('');

  // 4. Users (PBKDF2-SHA256 hash — password: Tam@2026!)
  const passwordHash = await hashPassword('Tam@2026!');
  const USERS = [
    { id: 1, username: 'superadmin', email: 'superadmin@potam.co.id', fullName: 'Administrator Utama PO TAM', jabatan: 'IT & System Manager', phone: '081270001001', roleId: 1 },
    { id: 2, username: 'admin', email: 'admin.ops@potam.co.id', fullName: 'Budi Santoso', jabatan: 'Admin Operasional', phone: '081270001002', roleId: 2 },
    { id: 3, username: 'operator', email: 'operator.cctv@potam.co.id', fullName: 'Siti Rahmawati', jabatan: 'Operator Monitoring CCTV', phone: '081270001003', roleId: 3 },
    { id: 4, username: 'supervisor', email: 'spv.monitoring@potam.co.id', fullName: 'Hendra Gunawan', jabatan: 'Supervisor Monitoring & Audit', phone: '081270001004', roleId: 4 },
  ];

  lines.push('-- 4. Users (password default: Tam@2026!)');
  for (const u of USERS) {
    lines.push(
      `INSERT OR IGNORE INTO users (id, username, email, fullName, passwordHash, phone, jabatan, isActive, roleId, createdAt, updatedAt) VALUES (${u.id}, ${esc(u.username)}, ${esc(u.email)}, ${esc(u.fullName)}, ${esc(passwordHash)}, ${esc(u.phone)}, ${esc(u.jabatan)}, 1, ${u.roleId}, ${esc(now)}, ${esc(now)});`
    );
  }
  lines.push('');

  // 5. System Settings
  const SETTINGS = [
    {
      id: 1,
      key: 'company_profile',
      category: 'general',
      description: 'Identitas resmi perusahaan untuk header laporan dan halaman publik',
      value: {
        namaPerusahaan: 'PT. TUNAS ANTARNUSA MUDA',
        namaSingkat: 'PO TAM',
        namaAplikasi: 'SISTEM MONITORING CCTV ARMADA PO TAM',
        alamat: 'Jl. Soekarno Hatta, Pekanbaru, Riau',
        telepon: '(0761) 555-0199',
        email: 'monitoring@potam.co.id',
      },
    },
    {
      id: 2,
      key: 'jenis_masalah_cctv',
      category: 'maintenance',
      description: 'Daftar dinamis jenis kerusakan/kendala CCTV armada',
      value: [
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
      ],
    },
    {
      id: 3,
      key: 'jenis_pelanggaran',
      category: 'pelanggaran',
      description: 'Daftar dinamis jenis pelanggaran operasional',
      value: [
        'Menaikkan Sewa',
        'Penumpang Tidak Tercatat',
        'Tidak Ada Surat Jalan',
        'Tidak Sesuai Manifest',
        'Manipulasi Data Penumpang',
        'Tidak Mengikuti SOP',
        'Pelanggaran Lainnya',
      ],
    },
    {
      id: 4,
      key: 'result_pelanggaran',
      category: 'pelanggaran',
      description: 'Daftar pilihan hasil tindak lanjut pelanggaran',
      value: ['SP1', 'SP2', 'Denda', 'Pembinaan', 'Teguran', 'Tidak Terbukti', 'Penyelesaian Lainnya'],
    },
    {
      id: 5,
      key: 'public_share_defaults',
      category: 'security',
      description: 'Pengaturan default tautan publik Bukti CCTV',
      value: { defaultExpiryDays: 14, defaultAllowDownload: true, maxExpiryDays: 90 },
    },
  ];

  lines.push('-- 5. System Settings');
  for (const s of SETTINGS) {
    lines.push(
      `INSERT OR IGNORE INTO system_settings (id, "key", value, category, description, updatedBy, updatedAt) VALUES (${s.id}, ${esc(s.key)}, ${esc(JSON.stringify(s.value))}, ${esc(s.category)}, ${esc(s.description)}, 'System Seed', ${esc(now)});`
    );
  }
  lines.push('');

  // 6. Master Trayek & Titik Pemeriksaan
  const TRAYEK = [
    {
      id: 1, kodeTrayek: 'PKU-DUMAI', namaTrayek: 'Pekanbaru - Dumai (AKDP)', jenisTrayek: 'AKDP', kotaAsal: 'Pekanbaru', kotaTujuan: 'Dumai', jarakKm: 195, estimasiJam: 3.5,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: 'KEBERANGKATAN', counted: 1 },
        { urutan: 2, kodeTitik: 'DMI', namaTitik: 'Dumai', tipeTitik: 'TUJUAN', counted: 1 },
      ],
    },
    {
      id: 2, kodeTrayek: 'DUMAI-PKU', namaTrayek: 'Dumai - Pekanbaru (AKDP)', jenisTrayek: 'AKDP', kotaAsal: 'Dumai', kotaTujuan: 'Pekanbaru', jarakKm: 195, estimasiJam: 3.5,
      titiks: [
        { urutan: 1, kodeTitik: 'DMI', namaTitik: 'Dumai', tipeTitik: 'KEBERANGKATAN', counted: 1 },
        { urutan: 2, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: 'TUJUAN', counted: 1 },
      ],
    },
    {
      id: 3, kodeTrayek: 'PKU-DURI', namaTrayek: 'Pekanbaru - Duri (AKDP)', jenisTrayek: 'AKDP', kotaAsal: 'Pekanbaru', kotaTujuan: 'Duri', jarakKm: 120, estimasiJam: 2.5,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: 'KEBERANGKATAN', counted: 1 },
        { urutan: 2, kodeTitik: 'KDS', namaTitik: 'Kandis (Transit)', tipeTitik: 'TRANSIT', counted: 0 },
        { urutan: 3, kodeTitik: 'DRI', namaTitik: 'Duri', tipeTitik: 'TUJUAN', counted: 1 },
      ],
    },
    {
      id: 4, kodeTrayek: 'PKU-SUKABUMI', namaTrayek: 'Pekanbaru - Sukabumi (AKAP)', jenisTrayek: 'AKAP', kotaAsal: 'Pekanbaru', kotaTujuan: 'Sukabumi', jarakKm: 1380, estimasiJam: 28,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: 'KEBERANGKATAN', counted: 1 },
        { urutan: 2, kodeTitik: 'JMB', namaTitik: 'Jambi (Transit)', tipeTitik: 'TRANSIT', counted: 0 },
        { urutan: 3, kodeTitik: 'SKB', namaTitik: 'Sukabumi', tipeTitik: 'TUJUAN', counted: 1 },
      ],
    },
    {
      id: 5, kodeTrayek: 'PKU-BANDUNG', namaTrayek: 'Pekanbaru - Bandung (AKAP)', jenisTrayek: 'AKAP', kotaAsal: 'Pekanbaru', kotaTujuan: 'Bandung', jarakKm: 1450, estimasiJam: 30,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: 'KEBERANGKATAN', counted: 1 },
        { urutan: 2, kodeTitik: 'MRK', namaTitik: 'Merak (Transit)', tipeTitik: 'TRANSIT', counted: 0 },
        { urutan: 3, kodeTitik: 'BDG', namaTitik: 'Bandung', tipeTitik: 'TUJUAN', counted: 1 },
      ],
    },
  ];

  lines.push('-- 6. Master Trayek & Titik Pemeriksaan');
  let tkId = 1;
  for (const t of TRAYEK) {
    lines.push(
      `INSERT OR IGNORE INTO trayek (id, kodeTrayek, namaTrayek, jenisTrayek, kotaAsal, kotaTujuan, jarakKm, estimasiJam, isActive, createdAt, updatedAt) VALUES (${t.id}, ${esc(t.kodeTrayek)}, ${esc(t.namaTrayek)}, ${esc(t.jenisTrayek)}, ${esc(t.kotaAsal)}, ${esc(t.kotaTujuan)}, ${t.jarakKm}, ${t.estimasiJam}, 1, ${esc(now)}, ${esc(now)});`
    );
    for (const tk of t.titiks) {
      lines.push(
        `INSERT OR IGNORE INTO titik_pemeriksaan (id, trayekId, urutan, kodeTitik, namaTitik, tipeTitik, isCountedForOccupancy, createdAt, updatedAt) VALUES (${tkId++}, ${t.id}, ${tk.urutan}, ${esc(tk.kodeTitik)}, ${esc(tk.namaTitik)}, ${esc(tk.tipeTitik)}, ${tk.counted}, ${esc(now)}, ${esc(now)});`
      );
    }
  }
  lines.push('');

  // 7. Katalog Kelas AKAP (7 seri resmi)
  const KATALOG = [
    { id: 1, kodeSeri: 'SERI A', namaSeri: 'SERI A', kategoriKelas: 'Pewe Class', jumlahSeat: 30, konfigurasiSeat: '2:2', fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Reclining Seat', 'Selimut & Bantal', 'Toilet', 'Snack'], deskripsi: 'Armada AKAP rute Bandung (Pewe Class).', warnaBadge: '#15803D' },
    { id: 2, kodeSeri: 'SERI A1', namaSeri: 'SERI A1', kategoriKelas: 'Soleram Class', jumlahSeat: 28, konfigurasiSeat: '2:2', fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Leg Rest', 'Selimut & Bantal', 'Toilet', 'Snack'], deskripsi: 'Armada AKAP rute Bandung (Soleram Class).', warnaBadge: '#0F766E' },
    { id: 3, kodeSeri: 'SERI B', namaSeri: 'SERI B', kategoriKelas: 'Business Class', jumlahSeat: 34, konfigurasiSeat: '2:2', fasilitas: ['AC', 'USB Charging', 'Reclining Seat', 'Toilet', 'Air Mineral'], deskripsi: 'Armada AKAP rute Sukabumi.', warnaBadge: '#B45309' },
    { id: 4, kodeSeri: 'SERI F', namaSeri: 'SERI F', kategoriKelas: 'Mandenai Class', jumlahSeat: 28, konfigurasiSeat: '2:2', fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Leg Rest', 'Toilet', 'Makan 1x'], deskripsi: 'Armada AKAP rute Medan (Mandenai Class).', warnaBadge: '#1D4ED8' },
    { id: 5, kodeSeri: 'SERI F1', namaSeri: 'SERI F1', kategoriKelas: 'Soleram Class', jumlahSeat: 28, konfigurasiSeat: '2:2', fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Leg Rest', 'Selimut & Bantal', 'Toilet', 'Makan 1x'], deskripsi: 'Armada AKAP rute Medan (Soleram Class).', warnaBadge: '#0369A1' },
    { id: 6, kodeSeri: 'SERI G', namaSeri: 'SERI G', kategoriKelas: 'Executive Limbanang', jumlahSeat: 30, konfigurasiSeat: '2:2', fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Reclining Seat', 'Toilet'], deskripsi: 'Armada AKAP rute Klari - Limbanang.', warnaBadge: '#7E22CE' },
    { id: 7, kodeSeri: 'SERI H', namaSeri: 'SERI H', kategoriKelas: 'Executive Bogor - Lubuk Basung', jumlahSeat: 30, konfigurasiSeat: '2:2', fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Reclining Seat', 'Selimut & Bantal', 'Toilet'], deskripsi: 'Armada AKAP rute Bogor - Lubuk Basung.', warnaBadge: '#B91C1C' },
  ];

  lines.push('-- 7. Katalog Kelas AKAP (7 seri resmi)');
  const kelasIdByCode = new Map(KATALOG.map((k) => [k.kodeSeri, k.id]));
  for (const k of KATALOG) {
    lines.push(
      `INSERT OR IGNORE INTO katalog_kelas (id, kodeSeri, namaSeri, kategoriKelas, jumlahSeat, konfigurasiSeat, fasilitas, deskripsi, warnaBadge, isActive, createdAt, updatedAt) VALUES (${k.id}, ${esc(k.kodeSeri)}, ${esc(k.namaSeri)}, ${esc(k.kategoriKelas)}, ${k.jumlahSeat}, ${esc(k.konfigurasiSeat)}, ${esc(JSON.stringify(k.fasilitas))}, ${esc(k.deskripsi)}, ${esc(k.warnaBadge)}, 1, ${esc(now)}, ${esc(now)});`
    );
  }
  lines.push('');

  // 8. Armada AKDP & AKAP
  const trayekIdByCode = new Map(TRAYEK.map((t) => [t.kodeTrayek, t.id]));
  const ARMADA: Array<{
    id: number; kodeArmada: string; platNomor: string; namaArmada: string; namaSopir: string | null;
    jenisTrayek: 'AKDP' | 'AKAP'; trayekKode: string; kapasitasKursi: number; tahunArmada: number;
    status: string; keterangan: string; seriKode?: string;
  }> = [
    { id: 1, kodeArmada: 'AKDP-001', platNomor: 'BM 7331 JU', namaArmada: 'CAM (LAPARTA)', namaSopir: 'Dedi', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 2, kodeArmada: 'AKDP-002', platNomor: 'BM 7342 JU', namaArmada: 'CAM (SAMUDRA) [SIMULASI]', namaSopir: 'Agus Salim', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2021, status: 'AKTIF', keterangan: 'Data simulasi armada AKDP PKU-DUMAI.' },
    { id: 3, kodeArmada: 'AKDP-003', platNomor: 'BM 7355 JU', namaArmada: 'CAM (MARATON) [SIMULASI]', namaSopir: 'Joko', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 30, tahunArmada: 2020, status: 'MAINTENANCE', keterangan: 'Data simulasi - sedang pengecekan unit CCTV.' },
    { id: 4, kodeArmada: 'AKDP-004', platNomor: 'BM 7368 JU', namaArmada: 'CAM (NUSANTARA) [SIMULASI]', namaSopir: 'Bambang P', jenisTrayek: 'AKDP', trayekKode: 'PKU-DURI', kapasitasKursi: 28, tahunArmada: 2021, status: 'AKTIF', keterangan: 'Data simulasi armada AKDP PKU-DURI.' },
    { id: 5, kodeArmada: 'AKDP-005', platNomor: 'BM 7379 JU', namaArmada: 'CAM (PERINTIS) [SIMULASI]', namaSopir: 'Darmawan', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 30, tahunArmada: 2019, status: 'NONAKTIF', keterangan: 'Data simulasi - cadangan/nonaktif sementara.' },
    { id: 6, kodeArmada: 'AKDP-006', platNomor: 'BM 7595 TU', namaArmada: 'CAM (CAKO)', namaSopir: 'Noval', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 7, kodeArmada: 'AKDP-007', platNomor: 'BM 7597 TU', namaArmada: 'CAM (ANNO)', namaSopir: 'Afri', jenisTrayek: 'AKDP', trayekKode: 'DUMAI-PKU', kapasitasKursi: 32, tahunArmada: 2022, status: 'AKTIF', keterangan: 'Armada AKDP trayek DUMAI-PKU.' },
    { id: 8, kodeArmada: 'AKDP-008', platNomor: 'BM 7790 TU', namaArmada: 'CAM (KINANTAN)', namaSopir: 'Eko', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 9, kodeArmada: 'AKDP-009', platNomor: 'BM 7082 AU', namaArmada: 'CAM (COMEL)', namaSopir: 'Ronal', jenisTrayek: 'AKDP', trayekKode: 'DUMAI-PKU', kapasitasKursi: 30, tahunArmada: 2021, status: 'AKTIF', keterangan: 'Armada AKDP trayek DUMAI-PKU.' },
    { id: 10, kodeArmada: 'AKDP-010', platNomor: 'BM 7154 AU', namaArmada: 'CAM (MANGGOPOH)', namaSopir: 'Adi', jenisTrayek: 'AKDP', trayekKode: 'DUMAI-PKU', kapasitasKursi: 32, tahunArmada: 2021, status: 'AKTIF', keterangan: 'Armada AKDP trayek DUMAI-PKU.' },
    { id: 11, kodeArmada: 'AKDP-011', platNomor: 'BM 7081 AU', namaArmada: 'CAM (KAMEK)', namaSopir: 'Alvin', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 30, tahunArmada: 2021, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 12, kodeArmada: 'AKDP-012', platNomor: 'BM 7791 TU', namaArmada: 'CAM (TANTAHARA)', namaSopir: 'Dedi', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 13, kodeArmada: 'AKDP-013', platNomor: 'B 7853 TGD', namaArmada: 'CAM (BIRUGO)', namaSopir: 'Fajar', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2023, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 14, kodeArmada: 'AKDP-014', platNomor: 'B 7833 TGD', namaArmada: 'CAM (GAREGEH)', namaSopir: 'Toni', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2023, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 15, kodeArmada: 'AKDP-015', platNomor: 'B 7832 TGD', namaArmada: 'CAM (CAMPAGO)', namaSopir: 'Eka', jenisTrayek: 'AKDP', trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2023, status: 'AKTIF', keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { id: 16, kodeArmada: 'AKAP-001', platNomor: 'B 7956 TGD', namaArmada: 'CAM (GUCCI)', namaSopir: null, jenisTrayek: 'AKAP', trayekKode: 'PKU-SUKABUMI', kapasitasKursi: 30, tahunArmada: 2023, status: 'AKTIF', seriKode: 'SERI A', keterangan: 'Data simulasi operasional trayek PKU-SUKABUMI.' },
    { id: 17, kodeArmada: 'AKAP-002', platNomor: 'BM 7912 TU', namaArmada: 'CAM (FERRARI) [SIMULASI]', namaSopir: null, jenisTrayek: 'AKAP', trayekKode: 'PKU-SUKABUMI', kapasitasKursi: 34, tahunArmada: 2022, status: 'AKTIF', seriKode: 'SERI B', keterangan: 'Data simulasi armada AKAP PKU-SUKABUMI.' },
    { id: 18, kodeArmada: 'AKAP-003', platNomor: 'BM 7924 TU', namaArmada: 'CAM (VERSACE) [SIMULASI]', namaSopir: null, jenisTrayek: 'AKAP', trayekKode: 'PKU-BANDUNG', kapasitasKursi: 28, tahunArmada: 2023, status: 'AKTIF', seriKode: 'SERI F', keterangan: 'Data simulasi armada AKAP PKU-BANDUNG.' },
    { id: 19, kodeArmada: 'AKAP-004', platNomor: 'BM 7938 TU', namaArmada: 'CAM (HERMES) [SIMULASI]', namaSopir: null, jenisTrayek: 'AKAP', trayekKode: 'PKU-BANDUNG', kapasitasKursi: 22, tahunArmada: 2024, status: 'MAINTENANCE', seriKode: 'SERI H', keterangan: 'Data simulasi - Trackvision offline.' },
    { id: 20, kodeArmada: 'AKAP-005', platNomor: 'BM 7941 TU', namaArmada: 'CAM (PRADA) [SIMULASI]', namaSopir: null, jenisTrayek: 'AKAP', trayekKode: 'PKU-SUKABUMI', kapasitasKursi: 30, tahunArmada: 2022, status: 'AKTIF', seriKode: 'SERI A', keterangan: 'Data simulasi armada AKAP PKU-SUKABUMI.' },
  ];

  lines.push('-- 8. Master Armada & Relasi Kelas AKAP');
  let akId = 1;
  for (const a of ARMADA) {
    const trayekId = trayekIdByCode.get(a.trayekKode)!;
    lines.push(
      `INSERT OR IGNORE INTO armada (id, kodeArmada, platNomor, namaArmada, namaSopir, jenisTrayek, trayekId, kapasitasKursi, tahunArmada, status, isSimulasi, keterangan, tanggalInput, createdAt, updatedAt) VALUES (${a.id}, ${esc(a.kodeArmada)}, ${esc(a.platNomor)}, ${esc(a.namaArmada)}, ${esc(a.namaSopir)}, ${esc(a.jenisTrayek)}, ${trayekId}, ${a.kapasitasKursi}, ${a.tahunArmada}, ${esc(a.status)}, 1, ${esc(a.keterangan)}, ${esc(now)}, ${esc(now)}, ${esc(now)});`
    );
    if (a.seriKode) {
      const kelasId = kelasIdByCode.get(a.seriKode)!;
      lines.push(
        `INSERT OR IGNORE INTO armada_kelas (id, armadaId, katalogKelasId, createdAt, updatedAt) VALUES (${akId++}, ${a.id}, ${kelasId}, ${esc(now)}, ${esc(now)});`
      );
    }
  }
  lines.push('');

  const outPath = path.resolve(process.cwd(), 'd1-migrations', 'seed.sql');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'), { encoding: 'utf8' });
  console.log(`Generated ${outPath} (${lines.length} lines).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
