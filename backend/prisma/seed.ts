import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  PrismaClient,
  JenisTrayek,
  StatusArmada,
  TipeTitik,
  StatusReportPenumpang,
  StatusMaintenance,
  StatusPelanggaran,
  KategoriBuktiFile,
  UploadStatus,
  TipeNotifikasi,
} from '@prisma/client';
import { calculateReportPenumpang, computeDailyGridRow } from '../src/utils/passengerCalc';

const prisma = new PrismaClient();

const PERMISSIONS = [
  // Dashboard
  { code: 'dashboard.view', name: 'Lihat Dashboard Monitoring', module: 'dashboard' },
  // Armada
  { code: 'armada.view', name: 'Lihat Master Armada', module: 'armada' },
  { code: 'armada.create', name: 'Tambah Armada', module: 'armada' },
  { code: 'armada.update', name: 'Edit Armada', module: 'armada' },
  { code: 'armada.delete', name: 'Hapus Armada', module: 'armada' },
  { code: 'armada.import_export', name: 'Import / Export Excel Armada', module: 'armada' },
  // Katalog Kelas AKAP
  { code: 'katalog_kelas.view', name: 'Lihat Katalog Kelas AKAP', module: 'katalog_kelas' },
  { code: 'katalog_kelas.manage', name: 'Kelola Katalog Kelas AKAP', module: 'katalog_kelas' },
  // Trayek
  { code: 'trayek.view', name: 'Lihat Master Trayek & Titik', module: 'trayek' },
  { code: 'trayek.manage', name: 'Kelola Master Trayek & Titik', module: 'trayek' },
  // Report Penumpang
  { code: 'report.view', name: 'Lihat Report Penumpang', module: 'report_penumpang' },
  { code: 'report.create', name: 'Input Report Penumpang', module: 'report_penumpang' },
  { code: 'report.update', name: 'Edit Report Penumpang', module: 'report_penumpang' },
  { code: 'report.delete', name: 'Hapus Report Penumpang', module: 'report_penumpang' },
  { code: 'report.escalate', name: 'Eskalasi ke Rekap Pelanggaran', module: 'report_penumpang' },
  // Maintenance CCTV
  { code: 'maintenance.view', name: 'Lihat Maintenance CCTV', module: 'maintenance_cctv' },
  { code: 'maintenance.create', name: 'Tambah Laporan Maintenance', module: 'maintenance_cctv' },
  { code: 'maintenance.update', name: 'Update / Verifikasi Maintenance', module: 'maintenance_cctv' },
  { code: 'maintenance.archive', name: 'Arsipkan Maintenance', module: 'maintenance_cctv' },
  { code: 'maintenance.delete', name: 'Hapus Maintenance', module: 'maintenance_cctv' },
  // Pelanggaran
  { code: 'pelanggaran.view', name: 'Lihat Rekap Pelanggaran', module: 'pelanggaran' },
  { code: 'pelanggaran.create', name: 'Tambah Pelanggaran', module: 'pelanggaran' },
  { code: 'pelanggaran.update', name: 'Update Status & Tindak Lanjut', module: 'pelanggaran' },
  { code: 'pelanggaran.delete', name: 'Hapus Pelanggaran', module: 'pelanggaran' },
  // Bukti CCTV
  { code: 'bukti.view', name: 'Lihat Bukti CCTV', module: 'bukti_cctv' },
  { code: 'bukti.upload', name: 'Upload Bukti CCTV & PDF', module: 'bukti_cctv' },
  { code: 'bukti.update', name: 'Edit Bukti & Relasi', module: 'bukti_cctv' },
  { code: 'bukti.share', name: 'Kelola Public Share Link', module: 'bukti_cctv' },
  { code: 'bukti.delete', name: 'Hapus Bukti CCTV', module: 'bukti_cctv' },
  // Okupansi
  { code: 'okupansi.view', name: 'Lihat Laporan Okupansi', module: 'okupansi' },
  { code: 'okupansi.export', name: 'Export Laporan Okupansi', module: 'okupansi' },
  // Sistem
  { code: 'users.manage', name: 'Kelola Pengguna & Hak Akses', module: 'users' },
  { code: 'logs.view', name: 'Lihat Log Aktivitas', module: 'activity_logs' },
  { code: 'settings.manage', name: 'Kelola Pengaturan Sistem', module: 'settings' },
];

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

function createSampleFiles() {
  const uploadsDir = path.resolve(process.cwd(), 'storage', 'uploads');
  const pdfDir = path.join(uploadsDir, 'pdfs');
  const videoDir = path.join(uploadsDir, 'videos');
  fs.mkdirSync(pdfDir, { recursive: true });
  fs.mkdirSync(videoDir, { recursive: true });

  // Sample minimal valid PDF
  const samplePdfContent = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj
4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
5 0 obj << /Length 135 >> stream
BT /F1 16 Tf 50 720 Td (PT. TUNAS ANTARNUSA MUDA - PO TAM) Tj 0 -30 Td /F1 12 Tf (Dokumen Simulasi Bukti Monitoring CCTV Armada) Tj ET
endstream endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000309 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
495
%%EOF`;

  const pdfKey1 = 'pdfs/simulasi-berita-acara-pku-dmi.pdf';
  const pdfKey2 = 'pdfs/simulasi-manifest-pku-skb.pdf';
  const pdfKey3 = 'pdfs/simulasi-surat-jalan-pku-bdg.pdf';

  for (const key of [pdfKey1, pdfKey2, pdfKey3]) {
    fs.writeFileSync(path.join(uploadsDir, key), samplePdfContent, 'utf-8');
  }

  // Sample minimal MP4 header stub (valid ftyp box so magic-byte check & download work)
  const mp4Stub = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // ftyp
    0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00, // isom
    0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32,
  ]);
  const vidKey1 = 'videos/simulasi-cctv-bm7331ju.mp4';
  const vidKey2 = 'videos/simulasi-cctv-b7956tgd.mp4';
  for (const key of [vidKey1, vidKey2]) {
    fs.writeFileSync(path.join(uploadsDir, key), mp4Stub);
  }

  return {
    pdfKey1,
    pdfKey2,
    pdfKey3,
    pdfSize: Buffer.byteLength(samplePdfContent),
    pdfHash: crypto.createHash('sha256').update(samplePdfContent).digest('hex'),
    vidKey1,
    vidKey2,
    vidSize: mp4Stub.length,
    vidHash: crypto.createHash('sha256').update(mp4Stub).digest('hex'),
  };
}

function dateUTC(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

async function main() {
  console.log('Memulai seed database Sistem Monitoring CCTV Armada PO TAM...');

  // 1. Permissions
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { name: perm.name, module: perm.module },
      create: perm,
    });
  }
  const allPerms = await prisma.permission.findMany();
  const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));

  // 2. Roles & RolePermissions
  const rolesData = [
    { code: 'SUPER_ADMIN', name: 'Super Admin', description: 'Akses penuh seluruh modul & konfigurasi sistem', isSystem: true },
    { code: 'ADMIN', name: 'Admin Operasional', description: 'Mengelola data armada, report, maintenance, bukti & pelanggaran', isSystem: true },
    { code: 'OPERATOR', name: 'Operator Monitoring CCTV', description: 'Input report penumpang, bukti CCTV, dan eskalasi pelanggaran', isSystem: true },
    { code: 'PIC_SUPERVISOR', name: 'PIC / Supervisor', description: 'Verifikasi temuan, tindak lanjut pelanggaran & laporan okupansi', isSystem: true },
  ];

  const roleMap = new Map<string, number>();
  for (const r of rolesData) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description },
      create: r,
    });
    roleMap.set(role.code, role.id);

    const allowedCodes = ROLE_PERMISSION_MAP[r.code] || [];
    for (const code of allowedCodes) {
      const permId = permByCode.get(code);
      if (permId) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
          update: {},
          create: { roleId: role.id, permissionId: permId },
        });
      }
    }
  }

  // 3. Users
  const passwordHash = await bcrypt.hash('Tam@2026!', 10);
  const usersSeed = [
    {
      username: 'superadmin',
      email: 'superadmin@potam.co.id',
      fullName: 'Administrator Utama PO TAM',
      jabatan: 'IT & System Manager',
      phone: '081270001001',
      roleCode: 'SUPER_ADMIN',
    },
    {
      username: 'admin',
      email: 'admin.ops@potam.co.id',
      fullName: 'Budi Santoso',
      jabatan: 'Admin Operasional',
      phone: '081270001002',
      roleCode: 'ADMIN',
    },
    {
      username: 'operator',
      email: 'operator.cctv@potam.co.id',
      fullName: 'Siti Rahmawati',
      jabatan: 'Operator Monitoring CCTV',
      phone: '081270001003',
      roleCode: 'OPERATOR',
    },
    {
      username: 'supervisor',
      email: 'spv.monitoring@potam.co.id',
      fullName: 'Hendra Gunawan',
      jabatan: 'Supervisor Monitoring & Audit',
      phone: '081270001004',
      roleCode: 'PIC_SUPERVISOR',
    },
  ];

  const userMap = new Map<string, number>();
  for (const u of usersSeed) {
    const user = await prisma.user.upsert({
      where: { username: u.username },
      update: { fullName: u.fullName, jabatan: u.jabatan },
      create: {
        username: u.username,
        email: u.email,
        fullName: u.fullName,
        passwordHash,
        phone: u.phone,
        jabatan: u.jabatan,
        roleId: roleMap.get(u.roleCode)!,
      },
    });
    userMap.set(u.username, user.id);
  }

  // 4. Master System Settings
  const settingsSeed = [
    {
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
      key: 'result_pelanggaran',
      category: 'pelanggaran',
      description: 'Daftar pilihan hasil tindak lanjut pelanggaran',
      value: [
        'SP1',
        'SP2',
        'Denda',
        'Pembinaan',
        'Teguran',
        'Tidak Terbukti',
        'Penyelesaian Lainnya',
      ],
    },
    {
      key: 'public_share_defaults',
      category: 'security',
      description: 'Pengaturan default tautan publik Bukti CCTV',
      value: {
        defaultExpiryDays: 14,
        defaultAllowDownload: true,
        maxExpiryDays: 90,
      },
    },
  ];

  for (const s of settingsSeed) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: {},
      create: { ...s, updatedBy: 'System Seed' },
    });
  }

  // 5. Master Trayek & Titik Pemeriksaan
  const trayekDefs = [
    {
      kodeTrayek: 'PKU-DUMAI',
      namaTrayek: 'Pekanbaru - Dumai (AKDP)',
      jenisTrayek: JenisTrayek.AKDP,
      kotaAsal: 'Pekanbaru',
      kotaTujuan: 'Dumai',
      jarakKm: 195,
      estimasiJam: 3.5,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: TipeTitik.KEBERANGKATAN, isCountedForOccupancy: true },
        { urutan: 2, kodeTitik: 'DMI', namaTitik: 'Dumai', tipeTitik: TipeTitik.TUJUAN, isCountedForOccupancy: true },
      ],
    },
    {
      kodeTrayek: 'DUMAI-PKU',
      namaTrayek: 'Dumai - Pekanbaru (AKDP)',
      jenisTrayek: JenisTrayek.AKDP,
      kotaAsal: 'Dumai',
      kotaTujuan: 'Pekanbaru',
      jarakKm: 195,
      estimasiJam: 3.5,
      titiks: [
        { urutan: 1, kodeTitik: 'DMI', namaTitik: 'Dumai', tipeTitik: TipeTitik.KEBERANGKATAN, isCountedForOccupancy: true },
        { urutan: 2, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: TipeTitik.TUJUAN, isCountedForOccupancy: true },
      ],
    },
    {
      kodeTrayek: 'PKU-DURI',
      namaTrayek: 'Pekanbaru - Duri (AKDP)',
      jenisTrayek: JenisTrayek.AKDP,
      kotaAsal: 'Pekanbaru',
      kotaTujuan: 'Duri',
      jarakKm: 120,
      estimasiJam: 2.5,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: TipeTitik.KEBERANGKATAN, isCountedForOccupancy: true },
        { urutan: 2, kodeTitik: 'KDS', namaTitik: 'Kandis (Transit)', tipeTitik: TipeTitik.TRANSIT, isCountedForOccupancy: false },
        { urutan: 3, kodeTitik: 'DRI', namaTitik: 'Duri', tipeTitik: TipeTitik.TUJUAN, isCountedForOccupancy: true },
      ],
    },
    {
      kodeTrayek: 'PKU-SUKABUMI',
      namaTrayek: 'Pekanbaru - Sukabumi (AKAP)',
      jenisTrayek: JenisTrayek.AKAP,
      kotaAsal: 'Pekanbaru',
      kotaTujuan: 'Sukabumi',
      jarakKm: 1380,
      estimasiJam: 28,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: TipeTitik.KEBERANGKATAN, isCountedForOccupancy: true },
        { urutan: 2, kodeTitik: 'JMB', namaTitik: 'Jambi (Transit)', tipeTitik: TipeTitik.TRANSIT, isCountedForOccupancy: false },
        { urutan: 3, kodeTitik: 'SKB', namaTitik: 'Sukabumi', tipeTitik: TipeTitik.TUJUAN, isCountedForOccupancy: true },
      ],
    },
    {
      kodeTrayek: 'PKU-BANDUNG',
      namaTrayek: 'Pekanbaru - Bandung (AKAP)',
      jenisTrayek: JenisTrayek.AKAP,
      kotaAsal: 'Pekanbaru',
      kotaTujuan: 'Bandung',
      jarakKm: 1450,
      estimasiJam: 30,
      titiks: [
        { urutan: 1, kodeTitik: 'PKU', namaTitik: 'Pekanbaru', tipeTitik: TipeTitik.KEBERANGKATAN, isCountedForOccupancy: true },
        { urutan: 2, kodeTitik: 'MRK', namaTitik: 'Merak (Transit)', tipeTitik: TipeTitik.TRANSIT, isCountedForOccupancy: false },
        { urutan: 3, kodeTitik: 'BDG', namaTitik: 'Bandung', tipeTitik: TipeTitik.TUJUAN, isCountedForOccupancy: true },
      ],
    },
  ];

  const trayekMap = new Map<string, number>();
  for (const t of trayekDefs) {
    const tr = await prisma.trayek.upsert({
      where: { kodeTrayek: t.kodeTrayek },
      update: { namaTrayek: t.namaTrayek },
      create: {
        kodeTrayek: t.kodeTrayek,
        namaTrayek: t.namaTrayek,
        jenisTrayek: t.jenisTrayek,
        kotaAsal: t.kotaAsal,
        kotaTujuan: t.kotaTujuan,
        jarakKm: t.jarakKm,
        estimasiJam: t.estimasiJam,
      },
    });
    trayekMap.set(tr.kodeTrayek, tr.id);

    for (const tk of t.titiks) {
      await prisma.titikPemeriksaan.upsert({
        where: { trayekId_urutan: { trayekId: tr.id, urutan: tk.urutan } },
        update: { namaTitik: tk.namaTitik, isCountedForOccupancy: tk.isCountedForOccupancy },
        create: {
          trayekId: tr.id,
          urutan: tk.urutan,
          kodeTitik: tk.kodeTitik,
          namaTitik: tk.namaTitik,
          tipeTitik: tk.tipeTitik,
          isCountedForOccupancy: tk.isCountedForOccupancy,
        },
      });
    }
  }

  // 6. Katalog Kelas AKAP (sinkron dengan Report Penumpang AKAP)
  const katalogDefs = [
    {
      kodeSeri: 'SERI A',
      namaSeri: 'SERI A',
      kategoriKelas: 'Pewe Class',
      jumlahSeat: 30,
      konfigurasiSeat: '2:2',
      fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Reclining Seat', 'Selimut & Bantal', 'Toilet', 'Snack'],
      deskripsi: 'Armada AKAP rute Bandung (Pewe Class).',
      warnaBadge: '#15803D',
    },
    {
      kodeSeri: 'SERI A1',
      namaSeri: 'SERI A1',
      kategoriKelas: 'Soleram Class',
      jumlahSeat: 28,
      konfigurasiSeat: '2:2',
      fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Leg Rest', 'Selimut & Bantal', 'Toilet', 'Snack'],
      deskripsi: 'Armada AKAP rute Bandung (Soleram Class).',
      warnaBadge: '#0F766E',
    },
    {
      kodeSeri: 'SERI B',
      namaSeri: 'SERI B',
      kategoriKelas: 'Business Class',
      jumlahSeat: 34,
      konfigurasiSeat: '2:2',
      fasilitas: ['AC', 'USB Charging', 'Reclining Seat', 'Toilet', 'Air Mineral'],
      deskripsi: 'Armada AKAP rute Sukabumi.',
      warnaBadge: '#B45309',
    },
    {
      kodeSeri: 'SERI F',
      namaSeri: 'SERI F',
      kategoriKelas: 'Mandenai Class',
      jumlahSeat: 28,
      konfigurasiSeat: '2:2',
      fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Leg Rest', 'Toilet', 'Makan 1x'],
      deskripsi: 'Armada AKAP rute Medan (Mandenai Class).',
      warnaBadge: '#1D4ED8',
    },
    {
      kodeSeri: 'SERI F1',
      namaSeri: 'SERI F1',
      kategoriKelas: 'Soleram Class',
      jumlahSeat: 28,
      konfigurasiSeat: '2:2',
      fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Leg Rest', 'Selimut & Bantal', 'Toilet', 'Makan 1x'],
      deskripsi: 'Armada AKAP rute Medan (Soleram Class).',
      warnaBadge: '#0369A1',
    },
    {
      kodeSeri: 'SERI G',
      namaSeri: 'SERI G',
      kategoriKelas: 'Executive Limbanang',
      jumlahSeat: 30,
      konfigurasiSeat: '2:2',
      fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Reclining Seat', 'Toilet'],
      deskripsi: 'Armada AKAP rute Klari - Limbanang.',
      warnaBadge: '#7E22CE',
    },
    {
      kodeSeri: 'SERI H',
      namaSeri: 'SERI H',
      kategoriKelas: 'Executive Bogor - Lubuk Basung',
      jumlahSeat: 30,
      konfigurasiSeat: '2:2',
      fasilitas: ['AC', 'USB Charging', 'Entertainment', 'Reclining Seat', 'Selimut & Bantal', 'Toilet'],
      deskripsi: 'Armada AKAP rute Bogor - Lubuk Basung.',
      warnaBadge: '#B91C1C',
    },
  ];

  const kelasMap = new Map<string, number>();
  for (const k of katalogDefs) {
    const kl = await prisma.katalogKelas.upsert({
      where: { kodeSeri: k.kodeSeri },
      update: {
        namaSeri: k.namaSeri,
        kategoriKelas: k.kategoriKelas,
        warnaBadge: k.warnaBadge,
        fasilitas: k.fasilitas,
        deskripsi: k.deskripsi,
      },
      create: k,
    });
    kelasMap.set(kl.kodeSeri, kl.id);
  }

  // 7. Armada AKDP & AKAP (termasuk armada dari contoh sheet DESEMBER - REPORT PNP AKDP)
  const armadaDefs = [
    // AKDP (pertahankan AKDP-001..005 agar kompatibel dengan seed sebelumnya)
    { kodeArmada: 'AKDP-001', platNomor: 'BM 7331 JU', namaArmada: 'CAM (LAPARTA)', namaSopir: 'Dedi', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { kodeArmada: 'AKDP-002', platNomor: 'BM 7342 JU', namaArmada: 'CAM (SAMUDRA) [SIMULASI]', namaSopir: 'Agus Salim', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2021, status: StatusArmada.AKTIF, keterangan: 'Data simulasi armada AKDP PKU-DUMAI.' },
    { kodeArmada: 'AKDP-003', platNomor: 'BM 7355 JU', namaArmada: 'CAM (MARATON) [SIMULASI]', namaSopir: 'Joko', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 30, tahunArmada: 2020, status: StatusArmada.MAINTENANCE, keterangan: 'Data simulasi — sedang pengecekan unit CCTV.' },
    { kodeArmada: 'AKDP-004', platNomor: 'BM 7368 JU', namaArmada: 'CAM (NUSANTARA) [SIMULASI]', namaSopir: 'Bambang P', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DURI', kapasitasKursi: 28, tahunArmada: 2021, status: StatusArmada.AKTIF, keterangan: 'Data simulasi armada AKDP PKU-DURI.' },
    { kodeArmada: 'AKDP-005', platNomor: 'BM 7379 JU', namaArmada: 'CAM (PERINTIS) [SIMULASI]', namaSopir: 'Darmawan', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 30, tahunArmada: 2019, status: StatusArmada.NONAKTIF, keterangan: 'Data simulasi — cadangan/nonaktif sementara.' },
    { kodeArmada: 'AKDP-006', platNomor: 'BM 7595 TU', namaArmada: 'CAM (CAKO)', namaSopir: 'Noval', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { kodeArmada: 'AKDP-007', platNomor: 'BM 7597 TU', namaArmada: 'CAM (ANNO)', namaSopir: 'Afri', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'DUMAI-PKU', kapasitasKursi: 32, tahunArmada: 2022, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek DUMAI-PKU.' },
    { kodeArmada: 'AKDP-008', platNomor: 'BM 7790 TU', namaArmada: 'CAM (KINANTAN)', namaSopir: 'Eko', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { kodeArmada: 'AKDP-009', platNomor: 'BM 7082 AU', namaArmada: 'CAM (COMEL)', namaSopir: 'Ronal', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'DUMAI-PKU', kapasitasKursi: 30, tahunArmada: 2021, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek DUMAI-PKU.' },
    { kodeArmada: 'AKDP-010', platNomor: 'BM 7154 AU', namaArmada: 'CAM (MANGGOPOH)', namaSopir: 'Adi', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'DUMAI-PKU', kapasitasKursi: 32, tahunArmada: 2021, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek DUMAI-PKU.' },
    { kodeArmada: 'AKDP-011', platNomor: 'BM 7081 AU', namaArmada: 'CAM (KAMEK)', namaSopir: 'Alvin', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 30, tahunArmada: 2021, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { kodeArmada: 'AKDP-012', platNomor: 'BM 7791 TU', namaArmada: 'CAM (TANTAHARA)', namaSopir: 'Dedi', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2022, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { kodeArmada: 'AKDP-013', platNomor: 'B 7853 TGD', namaArmada: 'CAM (BIRUGO)', namaSopir: 'Fajar', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2023, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { kodeArmada: 'AKDP-014', platNomor: 'B 7833 TGD', namaArmada: 'CAM (GAREGEH)', namaSopir: 'Toni', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2023, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    { kodeArmada: 'AKDP-015', platNomor: 'B 7832 TGD', namaArmada: 'CAM (CAMPAGO)', namaSopir: 'Eka', jenisTrayek: JenisTrayek.AKDP, trayekKode: 'PKU-DUMAI', kapasitasKursi: 32, tahunArmada: 2023, status: StatusArmada.AKTIF, keterangan: 'Armada AKDP trayek PKU-DUMAI.' },
    // AKAP
    { kodeArmada: 'AKAP-001', platNomor: 'B 7956 TGD', namaArmada: 'CAM (GUCCI)', jenisTrayek: JenisTrayek.AKAP, trayekKode: 'PKU-SUKABUMI', kapasitasKursi: 30, tahunArmada: 2023, status: StatusArmada.AKTIF, seriKode: 'SERI A', keterangan: 'Data simulasi operasional trayek PKU-SUKABUMI.' },
    { kodeArmada: 'AKAP-002', platNomor: 'BM 7912 TU', namaArmada: 'CAM (FERRARI) [SIMULASI]', jenisTrayek: JenisTrayek.AKAP, trayekKode: 'PKU-SUKABUMI', kapasitasKursi: 34, tahunArmada: 2022, status: StatusArmada.AKTIF, seriKode: 'SERI B', keterangan: 'Data simulasi armada AKAP PKU-SUKABUMI.' },
    { kodeArmada: 'AKAP-003', platNomor: 'BM 7924 TU', namaArmada: 'CAM (VERSACE) [SIMULASI]', jenisTrayek: JenisTrayek.AKAP, trayekKode: 'PKU-BANDUNG', kapasitasKursi: 28, tahunArmada: 2023, status: StatusArmada.AKTIF, seriKode: 'SERI F', keterangan: 'Data simulasi armada AKAP PKU-BANDUNG.' },
    { kodeArmada: 'AKAP-004', platNomor: 'BM 7938 TU', namaArmada: 'CAM (HERMES) [SIMULASI]', jenisTrayek: JenisTrayek.AKAP, trayekKode: 'PKU-BANDUNG', kapasitasKursi: 22, tahunArmada: 2024, status: StatusArmada.MAINTENANCE, seriKode: 'SERI H', keterangan: 'Data simulasi — Trackvision offline.' },
    { kodeArmada: 'AKAP-005', platNomor: 'BM 7941 TU', namaArmada: 'CAM (PRADA) [SIMULASI]', jenisTrayek: JenisTrayek.AKAP, trayekKode: 'PKU-SUKABUMI', kapasitasKursi: 30, tahunArmada: 2022, status: StatusArmada.AKTIF, seriKode: 'SERI A', keterangan: 'Data simulasi armada AKAP PKU-SUKABUMI.' },
  ];

  const armadaMap = new Map<string, { id: number; trayekId: number; jenisTrayek: JenisTrayek; katalogKelasId: number | null; namaArmada: string; platNomor: string }>();
  for (const a of armadaDefs) {
    const trayekId = trayekMap.get(a.trayekKode)!;
    const arm = await prisma.armada.upsert({
      where: { platNomor: a.platNomor },
      update: {
        namaArmada: a.namaArmada,
        namaSopir: 'namaSopir' in a ? (a as { namaSopir?: string }).namaSopir ?? null : undefined,
        status: a.status,
      },
      create: {
        kodeArmada: a.kodeArmada,
        platNomor: a.platNomor,
        namaArmada: a.namaArmada,
        namaSopir: 'namaSopir' in a ? (a as { namaSopir?: string }).namaSopir ?? null : null,
        jenisTrayek: a.jenisTrayek,
        trayekId,
        kapasitasKursi: a.kapasitasKursi,
        tahunArmada: a.tahunArmada,
        status: a.status,
        isSimulasi: true,
        keterangan: a.keterangan,
      },
    });

    let katalogKelasId: number | null = null;
    if (a.jenisTrayek === JenisTrayek.AKAP && a.seriKode) {
      katalogKelasId = kelasMap.get(a.seriKode)!;
      await prisma.armadaKelas.upsert({
        where: { armadaId: arm.id },
        update: { katalogKelasId },
        create: { armadaId: arm.id, katalogKelasId },
      });
    }

    const histCount = await prisma.armadaHistory.count({ where: { armadaId: arm.id } });
    if (histCount === 0) {
      await prisma.armadaHistory.create({
        data: {
          armadaId: arm.id,
          action: 'CREATED',
          changedByNama: 'Administrator Utama PO TAM',
          note: 'Data awal armada (simulasi) berhasil dimasukkan ke sistem.',
        },
      });
    }

    armadaMap.set(a.platNomor, {
      id: arm.id,
      trayekId,
      jenisTrayek: a.jenisTrayek,
      katalogKelasId,
      namaArmada: arm.namaArmada,
      platNomor: arm.platNomor,
    });
  }

  // 8. Report Penumpang (14 trip realistis lintas bulan 10-12 2026)
  const reportSeeds = [
    // AKDP
    { nomorReport: 'RP-AKDP-202612-001', plat: 'BM 7331 JU', tgl: dateUTC(2026, 12, 2), jam: '07:30', sopir: 'Rudi Hartono [SIM]', crew: 'Dodi', status: StatusReportPenumpang.SELESAI, isFinal: true, catatan: 'Data simulasi sesuai loket, manifest, dan CCTV.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 18, manifest: 18, cctv: 18 }, { urutan: 2, namaTitik: 'Dumai', loket: 12, manifest: 12, cctv: 12 }] },
    { nomorReport: 'RP-AKDP-202612-002', plat: 'BM 7331 JU', tgl: dateUTC(2026, 12, 5), jam: '10:00', sopir: 'Rudi Hartono [SIM]', crew: 'Dodi', status: StatusReportPenumpang.ADA_PELANGGARAN, isFinal: true, catatan: 'Ditemukan 3 penumpang naik di pinggir jalan tanpa tercatat manifest.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 16, manifest: 16, cctv: 19 }, { urutan: 2, namaTitik: 'Dumai', loket: 14, manifest: 14, cctv: 14 }] },
    { nomorReport: 'RP-AKDP-202612-003', plat: 'BM 7342 JU', tgl: dateUTC(2026, 12, 8), jam: '13:30', sopir: 'Agus Salim [SIM]', crew: 'Fajar', status: StatusReportPenumpang.TIDAK_ADA_SJ, isFinal: false, catatan: 'Dokumen surat jalan belum diterima operator monitoring.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 15, manifest: 15, cctv: 15 }, { urutan: 2, namaTitik: 'Dumai', loket: 10, manifest: 10, cctv: 10 }] },
    { nomorReport: 'RP-AKDP-202612-004', plat: 'BM 7355 JU', tgl: dateUTC(2026, 12, 11), jam: '08:00', sopir: 'Joko Widodo [SIM]', crew: 'Rizal', status: StatusReportPenumpang.TIDAK_ADA_CCTV, isFinal: false, catatan: 'Kamera kabin mati, laporan maintenance sudah dibuat.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 20, manifest: 20, cctv: 0 }, { urutan: 2, namaTitik: 'Dumai', loket: 8, manifest: 8, cctv: 0 }] },
    { nomorReport: 'RP-AKDP-202612-005', plat: 'BM 7368 JU', tgl: dateUTC(2026, 12, 15), jam: '09:15', sopir: 'Bambang P [SIM]', crew: 'Eko', status: StatusReportPenumpang.OKE, isFinal: true, catatan: 'Perjalanan normal termasuk transit Kandis (tidak dihitung ganda).', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 14, manifest: 14, cctv: 14 }, { urutan: 2, namaTitik: 'Kandis (Transit)', loket: 3, manifest: 3, cctv: 3, isTransit: true }, { urutan: 3, namaTitik: 'Duri', loket: 11, manifest: 11, cctv: 11 }] },
    { nomorReport: 'RP-AKDP-202611-006', plat: 'BM 7342 JU', tgl: dateUTC(2026, 11, 20), jam: '14:00', sopir: 'Agus Salim [SIM]', crew: 'Fajar', status: StatusReportPenumpang.SELESAI, isFinal: true, catatan: 'Arsip simulasi bulan November.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 22, manifest: 22, cctv: 22 }, { urutan: 2, namaTitik: 'Dumai', loket: 9, manifest: 9, cctv: 9 }] },
    { nomorReport: 'RP-AKDP-202610-007', plat: 'BM 7331 JU', tgl: dateUTC(2026, 10, 18), jam: '07:30', sopir: 'Rudi Hartono [SIM]', crew: 'Dodi', status: StatusReportPenumpang.MANIFEST_BELUM_FIX, isFinal: false, catatan: 'Manifest masih perlu rekonsiliasi loket Dumai.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 17, manifest: 15, cctv: 17 }, { urutan: 2, namaTitik: 'Dumai', loket: 11, manifest: 11, cctv: 11 }] },
    { nomorReport: 'RP-AKDP-202612-008', plat: 'BM 7379 JU', tgl: dateUTC(2026, 12, 22), jam: '16:00', sopir: 'Darmawan [SIM]', crew: 'Surya', status: StatusReportPenumpang.PERJALANAN_OFF, isFinal: false, catatan: 'Trip dibatalkan karena armada nonaktif sementara.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 0, manifest: 0, cctv: 0 }, { urutan: 2, namaTitik: 'Dumai', loket: 0, manifest: 0, cctv: 0 }] },
    // AKAP
    { nomorReport: 'RP-AKAP-202612-001', plat: 'B 7956 TGD', tgl: dateUTC(2026, 12, 3), jam: '15:00', sopir: 'Herman Syah [SIM]', crew: 'Andi', status: StatusReportPenumpang.SELESAI, isFinal: true, catatan: 'Data simulasi sesuai seluruh titik.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 18, manifest: 18, cctv: 18 }, { urutan: 2, namaTitik: 'Jambi (Transit)', loket: 4, manifest: 4, cctv: 4, isTransit: true }, { urutan: 3, namaTitik: 'Sukabumi', loket: 10, manifest: 10, cctv: 10 }] },
    { nomorReport: 'RP-AKAP-202612-002', plat: 'BM 7912 TU', tgl: dateUTC(2026, 12, 6), jam: '16:30', sopir: 'Zulkifli [SIM]', crew: 'Wahyu', status: StatusReportPenumpang.ADA_PELANGGARAN, isFinal: true, catatan: 'Terpantau 2 penumpang tambahan di luar loket Pekanbaru.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 20, manifest: 20, cctv: 22 }, { urutan: 2, namaTitik: 'Sukabumi', loket: 11, manifest: 11, cctv: 11 }] },
    { nomorReport: 'RP-AKAP-202612-003', plat: 'BM 7924 TU', tgl: dateUTC(2026, 12, 10), jam: '14:00', sopir: 'M. Yusuf [SIM]', crew: 'Reza', status: StatusReportPenumpang.BELUM_DIPERIKSA, isFinal: false, catatan: 'Menunggu review rekaman CCTV oleh operator.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 16, manifest: 16, cctv: 0 }, { urutan: 2, namaTitik: 'Bandung', loket: 10, manifest: 10, cctv: 0 }] },
    { nomorReport: 'RP-AKAP-202612-004', plat: 'BM 7941 TU', tgl: dateUTC(2026, 12, 14), jam: '15:30', sopir: 'Taufik H [SIM]', crew: 'Arif', status: StatusReportPenumpang.PERLU_INVESTIGASI, isFinal: false, catatan: 'Selisih 1 penumpang di titik Sukabumi, sedang klarifikasi loket.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 19, manifest: 19, cctv: 19 }, { urutan: 2, namaTitik: 'Sukabumi', loket: 8, manifest: 8, cctv: 9 }] },
    { nomorReport: 'RP-AKAP-202611-005', plat: 'B 7956 TGD', tgl: dateUTC(2026, 11, 22), jam: '15:00', sopir: 'Herman Syah [SIM]', crew: 'Andi', status: StatusReportPenumpang.SELESAI, isFinal: true, catatan: 'Arsip simulasi bulan November.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 21, manifest: 21, cctv: 21 }, { urutan: 2, namaTitik: 'Sukabumi', loket: 9, manifest: 9, cctv: 9 }] },
    { nomorReport: 'RP-AKAP-202610-006', plat: 'BM 7924 TU', tgl: dateUTC(2026, 10, 15), jam: '14:00', sopir: 'M. Yusuf [SIM]', crew: 'Reza', status: StatusReportPenumpang.OKE, isFinal: true, catatan: 'Arsip simulasi bulan Oktober.', titiks: [{ urutan: 1, namaTitik: 'Pekanbaru', loket: 18, manifest: 18, cctv: 18 }, { urutan: 2, namaTitik: 'Bandung', loket: 9, manifest: 9, cctv: 9 }] },
  ];

  const reportMap = new Map<string, number>();
  for (const rs of reportSeeds) {
    const arm = armadaMap.get(rs.plat)!;
    const calc = calculateReportPenumpang(
      rs.titiks.map((t) => ({
        urutan: t.urutan,
        namaTitik: t.namaTitik,
        isTransit: t.isTransit ?? false,
        jumlahLoket: t.loket,
        jumlahManifest: t.manifest,
        jumlahCctv: t.cctv,
      })),
      rs.status
    );

    const existing = await prisma.reportPenumpang.findUnique({ where: { nomorReport: rs.nomorReport } });
    if (existing) {
      reportMap.set(rs.nomorReport, existing.id);
      continue;
    }

    const created = await prisma.reportPenumpang.create({
      data: {
        nomorReport: rs.nomorReport,
        jenisTrayek: arm.jenisTrayek,
        tanggalPerjalanan: rs.tgl,
        jamKeberangkatan: rs.jam,
        armadaId: arm.id,
        trayekId: arm.trayekId,
        katalogKelasId: arm.katalogKelasId,
        namaSopir: rs.sopir,
        namaCrew: rs.crew,
        picMonitoringId: userMap.get('operator')!,
        picMonitoringNama: 'Siti Rahmawati',
        totalLoket: calc.totalLoket,
        totalManifest: calc.totalManifest,
        totalCctv: calc.totalCctv,
        selisihCctvManifest: calc.selisihCctvManifest,
        selisihManifestLoket: calc.selisihManifestLoket,
        selisihCctvLoket: calc.selisihCctvLoket,
        tingkatAnomali: calc.tingkatAnomali,
        indikasiPesan: calc.indikasiPesan,
        statusReport: rs.status,
        isFinal: rs.isFinal,
        isSimulasi: true,
        catatan: rs.catatan,
        createdById: userMap.get('operator')!,
        titiks: {
          create: calc.titiks.map((t) => ({
            urutan: t.urutan,
            namaTitik: t.namaTitik,
            isTransit: t.isTransit,
            jumlahLoket: t.jumlahLoket,
            jumlahManifest: t.jumlahManifest,
            jumlahCctv: t.jumlahCctv,
            selisihCctvManifest: t.selisihCctvManifest,
            selisihManifestLoket: t.selisihManifestLoket,
            selisihCctvLoket: t.selisihCctvLoket,
          })),
        },
        details: {
          create: {
            tipe: 'HISTORY',
            judul: 'Laporan dibuat (Data Simulasi)',
            catatan: rs.catatan,
            createdByNama: 'Siti Rahmawati',
          },
        },
      },
    });
    reportMap.set(rs.nomorReport, created.id);
  }

  // 8b. Seed contoh Input Harian Spreadsheet AKDP (SELASA, 1/12/2026) sesuai contoh sheet user
  const dailyTgl = dateUTC(2026, 12, 1);
  const dailySheetRows = [
    { slot: 1, plat: 'BM 7595 TU', arah: 'PKU - DUMAI', sopir: 'Noval', jam: '05.30', loket: 9, man: 9, cctv: 13, status: StatusReportPenumpang.NUMPANG_TRANSIT, warna: 'HIJAU', transit: 4, catatan: '4 transit' },
    { slot: 2, plat: 'BM 7597 TU', arah: 'DUMAI - PKU', sopir: 'Afri', jam: '05.30', loket: 11, man: 11, cctv: 11, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 3, plat: 'BM 7790 TU', arah: 'PKU - DUMAI', sopir: 'Eko', jam: '07.00', loket: 9, man: 9, cctv: 9, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 4, plat: 'BM 7082 AU', arah: 'DUMAI - PKU', sopir: 'Ronal', jam: '07.00', loket: 11, man: 11, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 5, plat: 'BM 7331 JU', arah: 'PKU - DUMAI', sopir: 'Dedi', jam: '09.00', loket: 18, man: 18, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 6, plat: 'BM 7154 AU', arah: 'DUMAI - PKU', sopir: 'Adi', jam: '09.00', loket: 10, man: 10, cctv: 19, status: StatusReportPenumpang.NUMPANG_TRANSIT, warna: 'HIJAU', transit: 9, catatan: '9 numpang & transit' },
    { slot: 7, plat: 'BM 7081 AU', arah: 'PKU - DUMAI', sopir: 'Alvin', jam: '10.00', loket: 14, man: 14, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 8, plat: 'BM 7791 TU', arah: 'DUMAI - PKU', sopir: 'Dedi', jam: '10.00', loket: 11, man: 11, cctv: 12, status: StatusReportPenumpang.NUMPANG_TRANSIT, warna: 'HIJAU', transit: 1, catatan: '1 transit' },
    { slot: 9, plat: 'B 7853 TGD', arah: 'PKU - DUMAI', sopir: 'Fajar', jam: '11.00', loket: 10, man: 10, cctv: 10, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 10, plat: 'BM 7595 TU', arah: 'DUMAI - PKU', sopir: 'Noval', jam: '11.00', loket: 26, man: 26, cctv: 26, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 11, plat: 'B 7833 TGD', arah: 'PKU - DUMAI', sopir: 'Toni', jam: '13.00', loket: 19, man: 19, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 12, plat: 'BM 7790 TU', arah: 'DUMAI - PKU', sopir: 'Eko', jam: '13.00', loket: 11, man: 11, cctv: 11, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 13, plat: 'B 7832 TGD', arah: 'PKU - DUMAI', sopir: 'Eka', jam: '14.00', loket: 25, man: 25, cctv: 26, status: StatusReportPenumpang.NUMPANG_TRANSIT, warna: 'HIJAU', transit: 1, catatan: '1 transit' },
    { slot: 14, plat: 'BM 7331 JU', arah: 'DUMAI - PKU', sopir: 'Dedi', jam: '14.00', loket: 7, man: 7, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 15, plat: 'BM 7597 TU', arah: 'PKU - DUMAI', sopir: 'Afri', jam: '15.00', loket: 14, man: 14, cctv: 14, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 16, plat: 'BM 7081 AU', arah: 'DUMAI - PKU', sopir: 'Alvin', jam: '15.00', loket: 11, man: 11, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 17, plat: 'BM 7082 AU', arah: 'PKU - DUMAI', sopir: 'Ronal', jam: '16.00', loket: 5, man: 5, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 18, plat: 'B 7853 TGD', arah: 'DUMAI - PKU', sopir: 'Fajar', jam: '16.00', loket: 13, man: 13, cctv: 13, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 19, plat: 'BM 7791 TU', arah: 'PKU - DUMAI', sopir: 'Didi', jam: '17.00', loket: 9, man: 10, cctv: 9, status: StatusReportPenumpang.MANIFEST_BELUM_FIX, warna: 'KUNING', transit: null, catatan: null },
    { slot: 20, plat: 'B 7833 TGD', arah: 'DUMAI - PKU', sopir: 'Toni', jam: '17.00', loket: 11, man: 11, cctv: null, status: StatusReportPenumpang.TIDAK_ADA_CCTV, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 21, plat: 'BM 7595 TU', arah: 'PKU - DUMAI', sopir: 'Novel', jam: '19.00', loket: 16, man: 16, cctv: 16, status: StatusReportPenumpang.OKE, warna: 'PUTIH', transit: null, catatan: null },
    { slot: 22, plat: 'B 7832 TGD', arah: 'DUMAI - PKU', sopir: 'Fery', jam: '19.00', loket: 4, man: 4, cctv: null, status: StatusReportPenumpang.BELUM_DIPERIKSA, warna: 'PUTIH', transit: null, catatan: null },
    { slot: 23, plat: 'BM 7790 TU', arah: 'PKU - DUMAI', sopir: 'EKO', jam: '20.00', loket: null, man: 7, cctv: null, status: StatusReportPenumpang.BELUM_DIPERIKSA, warna: 'HIJAU', transit: null, catatan: null },
    { slot: 24, plat: 'BM 7597 TU', arah: 'DUMAI - PKU', sopir: 'APRI', jam: '20.00', loket: 10, man: 10, cctv: 10, status: StatusReportPenumpang.OKE, warna: 'HIJAU', transit: null, catatan: null },
  ];

  for (const ds of dailySheetRows) {
    const nomorReport = `DS-AKDP-20261201-${String(ds.slot).padStart(2, '0')}`;
    const existing = await prisma.reportPenumpang.findUnique({ where: { nomorReport } });
    const arm = armadaMap.get(ds.plat);
    if (!arm) continue;
    const trId = ds.arah.startsWith('DUMAI') ? trayekMap.get('DUMAI-PKU')! : trayekMap.get('PKU-DUMAI')!;
    const calc = computeDailyGridRow({
      arahRute: ds.arah,
      loketVal: ds.loket,
      manifestVal: ds.man,
      cctvVal: ds.cctv,
      jumlahNumpangTransit: ds.transit,
      statusReport: ds.status,
      warnaStatus: ds.warna as 'HIJAU' | 'KUNING' | 'MERAH' | 'PUTIH',
      manualColor: true,
    });
    if (existing) {
      await prisma.reportPenumpang.update({
        where: { id: existing.id },
        data: {
          selisihTanya: calc.selisihTanya,
          jumlahNumpangTransit: calc.jumlahNumpangTransit,
          jumlahAkhirPku: calc.jumlahAkhirPku,
          jumlahAkhirDumai: calc.jumlahAkhirDumai,
          tingkatAnomali: calc.tingkatAnomali,
          indikasiPesan: calc.indikasiPesan,
          catatan: ds.catatan,
        },
      });
      continue;
    }
    await prisma.reportPenumpang.create({
      data: {
        nomorReport,
        jenisTrayek: JenisTrayek.AKDP,
        tanggalPerjalanan: dailyTgl,
        jamKeberangkatan: ds.jam,
        slotUrutan: ds.slot,
        arahRute: calc.arahRute,
        warnaStatus: calc.warnaStatus,
        loketVal: calc.loketVal,
        manifestVal: calc.manifestVal,
        cctvVal: calc.cctvVal,
        selisihTanya: calc.selisihTanya,
        jumlahNumpangTransit: calc.jumlahNumpangTransit,
        jumlahAkhirPku: calc.jumlahAkhirPku,
        jumlahAkhirDumai: calc.jumlahAkhirDumai,
        armadaId: arm.id,
        trayekId: trId,
        namaSopir: ds.sopir,
        catatan: ds.catatan,
        picMonitoringId: userMap.get('operator')!,
        picMonitoringNama: 'Siti Rahmawati',
        totalLoket: calc.totalLoket,
        totalManifest: calc.totalManifest,
        totalCctv: calc.totalCctv,
        selisihCctvManifest: calc.selisihCctvManifest,
        selisihManifestLoket: calc.selisihManifestLoket,
        selisihCctvLoket: calc.selisihCctvLoket,
        tingkatAnomali: calc.tingkatAnomali,
        indikasiPesan: calc.indikasiPesan,
        statusReport: ds.status,
        isFinal: ds.warna === 'HIJAU',
        isSimulasi: false,
        createdById: userMap.get('operator')!,
        titiks: {
          create: {
            urutan: 1,
            namaTitik: calc.checkpointNama,
            isTransit: false,
            jumlahLoket: calc.totalLoket,
            jumlahManifest: calc.totalManifest,
            jumlahCctv: calc.totalCctv,
            selisihCctvManifest: calc.selisihCctvManifest,
            selisihManifestLoket: calc.selisihManifestLoket,
            selisihCctvLoket: calc.selisihCctvLoket,
          },
        },
      },
    });
  }

  // 8c. Seed nilai Manifest Manual dari Rongrit untuk contoh tanggal 2026-12-01
  await prisma.systemSetting.upsert({
    where: { key: 'daily_manifest_AKDP_2026-12-01' },
    update: {},
    create: {
      key: 'daily_manifest_AKDP_2026-12-01',
      category: 'daily_manifest',
      description: 'Manifest manual dari Rongrit (AKDP 2026-12-01)',
      value: { manifestPku: 156, manifestDumai: 136 },
      updatedBy: 'System Seed',
    },
  });

  // 9. Maintenance CCTV (Aktif + Arsip)
  const maintSeeds = [
    { nomor: 'MTC-AKDP-202612-001', plat: 'BM 7355 JU', masalah: 'CCTV Mati', tgl: dateUTC(2026, 12, 11), teknisi: 'Tim Teknisi Riau', visit: dateUTC(2026, 12, 14), status: StatusMaintenance.PROSES, ket: 'Kamera kabin depan tidak menampilkan gambar sejak keberangkatan pagi.', isArchived: false },
    { nomor: 'MTC-AKDP-202612-002', plat: 'BM 7342 JU', masalah: 'Reposisi Cam', tgl: dateUTC(2026, 12, 16), teknisi: 'Andi Saputra', visit: null, status: StatusMaintenance.PENDING, ket: 'Sudut kamera pintu masuk miring, perlu reposisi.', isArchived: false },
    { nomor: 'MTC-AKAP-202612-003', plat: 'BM 7938 TU', masalah: 'Trackvision Offline', tgl: dateUTC(2026, 12, 12), teknisi: 'Tim Trackvision', visit: dateUTC(2026, 12, 18), status: StatusMaintenance.MENUNGGU_SPAREPART, ket: 'Modul GPS & antena Trackvision offline, menunggu penggantian kartu/modul.', isArchived: false },
    { nomor: 'MTC-AKAP-202612-004', plat: 'BM 7924 TU', masalah: 'GPS Tidak Update', tgl: dateUTC(2026, 12, 19), teknisi: 'Andi Saputra', visit: null, status: StatusMaintenance.MENUNGGU_JADWAL_VISIT, ket: 'Lokasi terakhir GPS berhenti di lintas timur.', isArchived: false },
    { nomor: 'MTC-AKDP-202611-005', plat: 'BM 7331 JU', masalah: 'Harddisk Tidak Merekam', tgl: dateUTC(2026, 11, 5), teknisi: 'Tim Teknisi Riau', visit: dateUTC(2026, 11, 6), status: StatusMaintenance.COMPLETE, ket: 'Harddisk DVR penuh dan tidak overwrite otomatis. Sudah diganti & normal.', isArchived: true, selesai: dateUTC(2026, 11, 7), verifikator: 'Hendra Gunawan', verNote: 'Rekaman CCTV sudah dites 24 jam dan normal.' },
  ];

  for (const m of maintSeeds) {
    const existing = await prisma.maintenanceCctv.findUnique({ where: { nomorLaporan: m.nomor } });
    if (existing) continue;
    const arm = armadaMap.get(m.plat)!;
    await prisma.maintenanceCctv.create({
      data: {
        nomorLaporan: m.nomor,
        armadaId: arm.id,
        jenisTrayek: arm.jenisTrayek,
        jenisMasalah: m.masalah,
        tanggalLaporan: m.tgl,
        teknisiPic: m.teknisi,
        tanggalVisit: m.visit,
        keterangan: m.ket,
        status: m.status,
        isArchived: m.isArchived,
        archivedAt: m.isArchived ? m.selesai : null,
        tanggalSelesai: m.selesai ?? null,
        verifikatorNama: m.verifikator ?? null,
        catatanVerifikasi: m.verNote ?? null,
        isSimulasi: true,
        createdById: userMap.get('admin')!,
        histories: {
          create: {
            action: m.isArchived ? 'ARCHIVED' : 'CREATED',
            statusSesudah: m.status,
            catatan: m.isArchived ? 'Maintenance selesai diverifikasi dan diarsipkan.' : m.ket,
            createdByNama: m.isArchived ? 'Hendra Gunawan' : 'Budi Santoso',
          },
        },
      },
    });
  }

  // 10. Pelanggaran (terhubung dengan Report Penumpang)
  const pelSeeds = [
    {
      nomor: 'PLG-AKDP-202612-001',
      plat: 'BM 7331 JU',
      reportNomor: 'RP-AKDP-202612-002',
      sopir: 'Rudi Hartono [SIM]',
      crew: 'Dodi',
      tgl: dateUTC(2026, 12, 5),
      jam: '10:00',
      jenis: 'Menaikkan Sewa',
      jumlah: 3,
      selisih: 3,
      lokasi: 'Lintas Pekanbaru - Dumai KM 42',
      finding: 'Ditemukan indikasi 3 penumpang naik di luar loket dan tidak tercantum dalam manifest berdasarkan perbandingan CCTV vs manifest.',
      actionPlan: 'Melakukan klarifikasi kepada sopir, pemeriksaan ulang rekaman CCTV, dan koordinasi dengan bagian operasional & SDM.',
      result: 'SP1',
      status: StatusPelanggaran.PROSES,
    },
    {
      nomor: 'PLG-AKAP-202612-002',
      plat: 'BM 7912 TU',
      reportNomor: 'RP-AKAP-202612-002',
      sopir: 'Zulkifli [SIM]',
      crew: 'Wahyu',
      tgl: dateUTC(2026, 12, 6),
      jam: '16:30',
      jenis: 'Penumpang Tidak Tercatat',
      jumlah: 2,
      selisih: 2,
      lokasi: 'Keluar Pool Pekanbaru',
      finding: 'Terpantau 2 penumpang tambahan pada rekaman CCTV keberangkatan dibandingkan daftar manifest loket.',
      actionPlan: 'Meminta keterangan crew dan melakukan audit tiket loket.',
      result: null,
      status: StatusPelanggaran.MENUNGGU_KLARIFIKASI,
    },
    {
      nomor: 'PLG-AKDP-202612-003',
      plat: 'BM 7342 JU',
      reportNomor: 'RP-AKDP-202612-003',
      sopir: 'Agus Salim [SIM]',
      crew: 'Fajar',
      tgl: dateUTC(2026, 12, 8),
      jam: '13:30',
      jenis: 'Tidak Ada Surat Jalan',
      jumlah: 0,
      selisih: 0,
      lokasi: 'Loket Pekanbaru',
      finding: 'Unit berangkat tanpa melampirkan dokumentasi Surat Jalan ke tim monitoring.',
      actionPlan: 'Teguran administratif kepada petugas loket dan crew.',
      result: 'Teguran',
      status: StatusPelanggaran.SELESAI,
    },
  ];

  const pelMap = new Map<string, number>();
  for (const p of pelSeeds) {
    const existing = await prisma.pelanggaran.findUnique({ where: { nomorLaporan: p.nomor } });
    if (existing) {
      pelMap.set(p.nomor, existing.id);
      continue;
    }
    const arm = armadaMap.get(p.plat)!;
    const created = await prisma.pelanggaran.create({
      data: {
        nomorLaporan: p.nomor,
        jenisTrayek: arm.jenisTrayek,
        armadaId: arm.id,
        reportPenumpangId: p.reportNomor ? reportMap.get(p.reportNomor) ?? null : null,
        trayekId: arm.trayekId,
        katalogKelasId: arm.katalogKelasId,
        namaSopir: p.sopir,
        namaCrew: p.crew,
        tanggalKejadian: p.tgl,
        jamKeberangkatan: p.jam,
        picMonitoringId: userMap.get('supervisor')!,
        picMonitoringNama: 'Hendra Gunawan',
        jenisPelanggaran: p.jenis,
        jumlahPenumpangTerkait: p.jumlah,
        lokasiKejadian: p.lokasi,
        selisihPenumpang: p.selisih,
        findingReport: p.finding,
        actionPlan: p.actionPlan,
        result: p.result,
        status: p.status,
        isSimulasi: true,
        createdById: userMap.get('operator')!,
        histories: {
          create: [
            {
              action: 'CREATED',
              statusSesudah: 'BELUM_SELESAI',
              catatan: 'Laporan pelanggaran dibuat dari hasil eskalasi monitoring CCTV.',
              createdByNama: 'Siti Rahmawati',
            },
            {
              action: 'STATUS_UPDATED',
              statusSebelum: 'BELUM_SELESAI',
              statusSesudah: p.status,
              catatan: p.actionPlan,
              createdByNama: 'Hendra Gunawan',
            },
          ],
        },
      },
    });
    pelMap.set(p.nomor, created.id);
  }

  // 11. Sample files + Bukti CCTV + Public Share Tokens
  const files = createSampleFiles();

  const buktiSeeds = [
    {
      kode: 'BKT-202612-001',
      judul: 'Bukti Rekaman Selisih Penumpang PKU - Dumai (BM 7331 JU)',
      plat: 'BM 7331 JU',
      tgl: dateUTC(2026, 12, 5),
      jam: '10:15',
      rute: 'Pekanbaru - Dumai',
      sopir: 'Rudi Hartono [SIM]',
      crew: 'Dodi',
      catatan: 'Cuplikan rekaman simulasi dan dokumen Berita Acara terkait temuan +3 penumpang tidak tercatat.',
      reportNomor: 'RP-AKDP-202612-002',
      pelNomor: 'PLG-AKDP-202612-001',
      token: 'tam-demo-akdp-8fK92mXaPq7',
      allowDownload: true,
      isRevoked: false,
      fileVideo: { key: files.vidKey1, name: 'rekaman-bm7331ju-simulasi.mp4' },
      filePdf: { key: files.pdfKey1, name: 'berita-acara-bm7331ju.pdf', sub: 'Berita Acara' },
    },
    {
      kode: 'BKT-202612-002',
      judul: 'Bukti Rekaman Keberangkatan PKU - Sukabumi (BM 7912 TU)',
      plat: 'BM 7912 TU',
      tgl: dateUTC(2026, 12, 6),
      jam: '16:40',
      rute: 'Pekanbaru - Sukabumi',
      sopir: 'Zulkifli [SIM]',
      crew: 'Wahyu',
      catatan: 'Rekaman CCTV keberangkatan serta salinan manifest loket Pekanbaru (data simulasi).',
      reportNomor: 'RP-AKAP-202612-002',
      pelNomor: 'PLG-AKAP-202612-002',
      token: 'tam-demo-akap-3xL77nVbRt9',
      allowDownload: false,
      isRevoked: false,
      fileVideo: { key: files.vidKey2, name: 'rekaman-bm7912tu-simulasi.mp4' },
      filePdf: { key: files.pdfKey2, name: 'manifest-pku-sukabumi.pdf', sub: 'Manifest' },
    },
  ];

  for (const b of buktiSeeds) {
    const existing = await prisma.buktiCctv.findUnique({ where: { kodeBukti: b.kode } });
    if (existing) continue;
    const arm = armadaMap.get(b.plat)!;

    const bukti = await prisma.buktiCctv.create({
      data: {
        kodeBukti: b.kode,
        judul: b.judul,
        armadaId: arm.id,
        jenisTrayek: arm.jenisTrayek,
        katalogKelasId: arm.katalogKelasId,
        tanggalKejadian: b.tgl,
        jamKejadian: b.jam,
        ruteLabel: b.rute,
        namaSopir: b.sopir,
        namaCrew: b.crew,
        picPengunggahId: userMap.get('operator')!,
        picPengunggahNama: 'Siti Rahmawati',
        catatan: b.catatan,
        isSimulasi: true,
        files: {
          create: [
            {
              kategori: KategoriBuktiFile.VIDEO,
              subKategori: 'Video CCTV',
              originalName: b.fileVideo.name,
              storageKey: b.fileVideo.key,
              storageDriver: 'local',
              mimeType: 'video/mp4',
              fileSize: BigInt(files.vidSize),
              checksumSha256: files.vidHash,
              uploadStatus: UploadStatus.COMPLETED,
            },
            {
              kategori: KategoriBuktiFile.DOKUMEN_PDF,
              subKategori: b.filePdf.sub,
              originalName: b.filePdf.name,
              storageKey: b.filePdf.key,
              storageDriver: 'local',
              mimeType: 'application/pdf',
              fileSize: BigInt(files.pdfSize),
              checksumSha256: files.pdfHash,
              uploadStatus: UploadStatus.COMPLETED,
            },
          ],
        },
        shareTokens: {
          create: {
            token: b.token,
            label: 'Tautan Evaluasi Manajemen',
            isActive: !b.isRevoked,
            isRevoked: b.isRevoked,
            allowDownload: b.allowDownload,
            expiresAt: dateUTC(2027, 3, 31),
            createdByNama: 'Siti Rahmawati',
          },
        },
      },
    });

    const repId = reportMap.get(b.reportNomor);
    if (repId) {
      await prisma.buktiReportLink.create({
        data: { buktiCctvId: bukti.id, reportPenumpangId: repId },
      });
    }
    const pelId = pelMap.get(b.pelNomor);
    if (pelId) {
      await prisma.buktiPelanggaranLink.create({
        data: { buktiCctvId: bukti.id, pelanggaranId: pelId },
      });
    }
  }

  // 12. Notifications & Activity Logs awal
  const notifCount = await prisma.notification.count();
  if (notifCount === 0) {
    await prisma.notification.createMany({
      data: [
        {
          type: TipeNotifikasi.DANGER,
          module: 'report_penumpang',
          title: 'Indikasi Selisih CCTV > Manifest (+3)',
          message: 'Armada BM 7331 JU (RP-AKDP-202612-002) terdeteksi selisih +3 penumpang.',
          linkPath: '/report-penumpang?tab=AKDP',
        },
        {
          type: TipeNotifikasi.WARNING,
          module: 'maintenance_cctv',
          title: 'CCTV Bermasalah - Trackvision Offline',
          message: 'Armada BM 7938 TU (SERI H) menunggu sparepart modul Trackvision.',
          linkPath: '/maintenance-cctv?tab=AKAP',
        },
        {
          type: TipeNotifikasi.INFO,
          module: 'bukti_cctv',
          title: 'Bukti CCTV Baru Diunggah',
          message: 'Bukti BKT-202612-001 telah diunggah dan siap dibagikan melalui link publik.',
          linkPath: '/bukti-cctv',
        },
      ],
    });
  }

  const logCount = await prisma.activityLog.count();
  if (logCount === 0) {
    await prisma.activityLog.createMany({
      data: [
        {
          userId: userMap.get('operator')!,
          userNama: 'Siti Rahmawati',
          userRole: 'OPERATOR',
          action: 'CREATE_REPORT',
          module: 'report_penumpang',
          entityType: 'ReportPenumpang',
          entityId: 'RP-AKDP-202612-002',
          description: 'Menginput Report Penumpang BM 7331 JU (selisih +3 CCTV vs Manifest).',
        },
        {
          userId: userMap.get('operator')!,
          userNama: 'Siti Rahmawati',
          userRole: 'OPERATOR',
          action: 'ESCALATE_PELANGGARAN',
          module: 'pelanggaran',
          entityType: 'Pelanggaran',
          entityId: 'PLG-AKDP-202612-001',
          description: 'Membuat eskalasi pelanggaran Menaikkan Sewa untuk BM 7331 JU.',
        },
        {
          userId: userMap.get('admin')!,
          userNama: 'Budi Santoso',
          userRole: 'ADMIN',
          action: 'CREATE_MAINTENANCE',
          module: 'maintenance_cctv',
          entityType: 'MaintenanceCctv',
          entityId: 'MTC-AKAP-202612-003',
          description: 'Melaporkan kendala Trackvision Offline pada armada BM 7938 TU.',
        },
        {
          userId: userMap.get('supervisor')!,
          userNama: 'Hendra Gunawan',
          userRole: 'PIC_SUPERVISOR',
          action: 'ARCHIVE_MAINTENANCE',
          module: 'maintenance_cctv',
          entityType: 'MaintenanceCctv',
          entityId: 'MTC-AKDP-202611-005',
          description: 'Memverifikasi dan mengarsipkan perbaikan Harddisk BM 7331 JU.',
        },
      ],
    });
  }

  console.log('Seed selesai! Akun login simulasi:');
  console.log('  - superadmin / Tam@2026!');
  console.log('  - admin      / Tam@2026!');
  console.log('  - operator   / Tam@2026!');
  console.log('  - supervisor / Tam@2026!');
}

main()
  .catch((e) => {
    console.error('Seed gagal:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
