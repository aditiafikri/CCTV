import { prisma } from '../config/prisma';

/**
 * Memastikan selalu ada minimal 1 record Trayek default untuk AKDP/AKAP
 * sehingga tambah armada atau simpan report tidak pernah gagal meski tabel trayek kosong.
 */
export async function ensureDefaultTrayek(jenisTrayek: 'AKDP' | 'AKAP') {
  const preferredKode = jenisTrayek === 'AKDP' ? 'PKU-DUMAI' : undefined;
  const existing =
    (preferredKode
      ? await prisma.trayek.findFirst({ where: { kodeTrayek: preferredKode, deletedAt: null } })
      : null) ||
    (await prisma.trayek.findFirst({
      where: { jenisTrayek, deletedAt: null },
      orderBy: { id: 'asc' },
    }));

  if (existing) return existing;

  const isAkdp = jenisTrayek === 'AKDP';
  const kodeTrayek = isAkdp ? 'PKU-DUMAI' : 'AKAP-UMUM';

  return prisma.trayek.upsert({
    where: { kodeTrayek },
    update: {
      deletedAt: null,
      isActive: true,
    },
    create: {
      kodeTrayek,
      namaTrayek: isAkdp ? 'Pekanbaru - Dumai' : 'Lintas AKAP',
      jenisTrayek,
      kotaAsal: 'Pekanbaru',
      kotaTujuan: isAkdp ? 'Dumai' : 'Bandung',
      isActive: true,
    },
  });
}
