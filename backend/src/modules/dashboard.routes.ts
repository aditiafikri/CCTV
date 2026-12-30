import { Router } from 'express';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { asyncHandler } from '../middleware/error.middleware';

const router = Router();

router.use(requireAuth, requirePermission('dashboard.view'));

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const tahun = Number(req.query.tahun) || new Date().getFullYear();

    const [
      armadaAll,
      reportsAll,
      maintAll,
      pelanggaranAll,
      recentActivities,
      trayeks,
    ] = await Promise.all([
      prisma.armada.findMany({
        where: { deletedAt: null },
        select: { id: true, jenisTrayek: true, status: true },
      }),
      prisma.reportPenumpang.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          jenisTrayek: true,
          trayekId: true,
          tanggalPerjalanan: true,
          totalManifest: true,
          totalCctv: true,
          totalLoket: true,
          selisihCctvManifest: true,
          tingkatAnomali: true,
          statusReport: true,
        },
      }),
      prisma.maintenanceCctv.findMany({
        where: { deletedAt: null },
        select: { id: true, armadaId: true, status: true, isArchived: true, jenisMasalah: true, jenisTrayek: true },
      }),
      prisma.pelanggaran.findMany({
        where: { deletedAt: null },
        select: { id: true, jenisTrayek: true, status: true, tanggalKejadian: true, jenisPelanggaran: true },
      }),
      prisma.activityLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      prisma.trayek.findMany({
        where: { deletedAt: null },
        select: { id: true, kodeTrayek: true, namaTrayek: true, jenisTrayek: true },
      }),
    ]);

    // 1. Statistik Armada
    const totalArmadaAkdp = armadaAll.filter((a) => a.jenisTrayek === 'AKDP').length;
    const totalArmadaAkap = armadaAll.filter((a) => a.jenisTrayek === 'AKAP').length;
    const armadaAktif = armadaAll.filter((a) => a.status === 'AKTIF').length;
    const armadaMaintenance = armadaAll.filter((a) => a.status === 'MAINTENANCE').length;
    const armadaNonaktif = armadaAll.filter((a) => a.status === 'NONAKTIF').length;

    // 2. Statistik Report Penumpang
    const totalTripAkdp = reportsAll.filter((r) => r.jenisTrayek === 'AKDP').length;
    const totalTripAkap = reportsAll.filter((r) => r.jenisTrayek === 'AKAP').length;
    const tripBelumDimonitoring = reportsAll.filter((r) => r.statusReport === 'BELUM_DIPERIKSA').length;
    const tripSudahDimonitoring = reportsAll.length - tripBelumDimonitoring;
    const tripSelisih = reportsAll.filter((r) => r.selisihCctvManifest !== 0).length;
    const tripIndikasiPelanggaran = reportsAll.filter((r) => r.tingkatAnomali === 'INDIKASI_PELANGGARAN').length;

    // 3. Statistik Maintenance CCTV
    const activeMaint = maintAll.filter((m) => !m.isArchived);
    const armadaBermasalahSet = new Set(activeMaint.map((m) => m.armadaId));
    const maintenancePending = activeMaint.filter((m) => m.status === 'PENDING' || m.status === 'MENUNGGU_JADWAL_VISIT').length;
    const maintenanceProses = activeMaint.filter((m) => m.status === 'PROSES' || m.status === 'MENUNGGU_SPAREPART').length;
    const maintenanceSelesai = maintAll.filter((m) => m.status === 'COMPLETE').length;
    const armadaCctvNormal = Math.max(0, armadaAll.length - armadaBermasalahSet.size);

    // 4. Statistik Pelanggaran
    const pelanggaranAkdp = pelanggaranAll.filter((p) => p.jenisTrayek === 'AKDP').length;
    const pelanggaranAkap = pelanggaranAll.filter((p) => p.jenisTrayek === 'AKAP').length;
    const pelanggaranProses = pelanggaranAll.filter((p) =>
      ['PROSES', 'MENUNGGU_KLARIFIKASI', 'MENUNGGU_KEPUTUSAN'].includes(p.status)
    ).length;
    const pelanggaranBelumSelesai = pelanggaranAll.filter((p) => p.status === 'BELUM_SELESAI').length;
    const pelanggaranSelesai = pelanggaranAll.filter((p) => p.status === 'SELESAI').length;

    // 5. Grafik 12 bulan untuk tahun dipilih
    const bulanLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const penumpangBulanan = bulanLabels.map((bulan, idx) => {
      const rows = reportsAll.filter((r) => {
        const d = new Date(r.tanggalPerjalanan);
        return d.getUTCFullYear() === tahun && d.getUTCMonth() === idx && r.statusReport !== 'PERJALANAN_OFF';
      });
      return {
        bulan,
        cctv: rows.reduce((s, r) => s + r.totalCctv, 0),
        manifest: rows.reduce((s, r) => s + r.totalManifest, 0),
        loket: rows.reduce((s, r) => s + r.totalLoket, 0),
      };
    });

    const pelanggaranBulanan = bulanLabels.map((bulan, idx) => {
      const rows = pelanggaranAll.filter((p) => {
        const d = new Date(p.tanggalKejadian);
        return d.getUTCFullYear() === tahun && d.getUTCMonth() === idx;
      });
      return {
        bulan,
        akdp: rows.filter((p) => p.jenisTrayek === 'AKDP').length,
        akap: rows.filter((p) => p.jenisTrayek === 'AKAP').length,
        total: rows.length,
      };
    });

    const maintMasalahMap = new Map<string, number>();
    for (const m of activeMaint) {
      maintMasalahMap.set(m.jenisMasalah, (maintMasalahMap.get(m.jenisMasalah) || 0) + 1);
    }
    const grafikMaintenance = Array.from(maintMasalahMap.entries()).map(([jenis, jumlah]) => ({
      jenis,
      jumlah,
    }));

    const trayekMap = new Map(trayeks.map((t) => [t.id, t]));
    const tripPerTrayekMap = new Map<string, { trayek: string; jenis: string; jumlahTrip: number }>();
    for (const r of reportsAll) {
      const tr = trayekMap.get(r.trayekId);
      const label = tr ? tr.kodeTrayek : `Trayek #${r.trayekId}`;
      const cur = tripPerTrayekMap.get(label) || {
        trayek: label,
        jenis: r.jenisTrayek,
        jumlahTrip: 0,
      };
      cur.jumlahTrip += 1;
      tripPerTrayekMap.set(label, cur);
    }

    res.json({
      tahun,
      statistikArmada: {
        totalAkdp: totalArmadaAkdp,
        totalAkap: totalArmadaAkap,
        totalSeluruh: armadaAll.length,
        aktif: armadaAktif,
        maintenance: armadaMaintenance,
        nonaktif: armadaNonaktif,
      },
      statistikReport: {
        totalTripAkdp,
        totalTripAkap,
        sudahDimonitoring: tripSudahDimonitoring,
        belumDimonitoring: tripBelumDimonitoring,
        selisihPenumpang: tripSelisih,
        indikasiPelanggaran: tripIndikasiPelanggaran,
      },
      statistikMaintenance: {
        cctvBermasalah: armadaBermasalahSet.size,
        pending: maintenancePending,
        dalamProses: maintenanceProses,
        selesai: maintenanceSelesai,
        armadaNormal: armadaCctvNormal,
      },
      statistikPelanggaran: {
        total: pelanggaranAll.length,
        akdp: pelanggaranAkdp,
        akap: pelanggaranAkap,
        dalamProses: pelanggaranProses,
        belumSelesai: pelanggaranBelumSelesai,
        selesai: pelanggaranSelesai,
      },
      grafik: {
        penumpangBulanan,
        pelanggaranBulanan,
        maintenance: grafikMaintenance,
        tripPerTrayek: Array.from(tripPerTrayekMap.values()),
      },
      aktivitasTerbaru: recentActivities,
    });
  })
);

export default router;
