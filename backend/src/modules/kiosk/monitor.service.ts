import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, assertOutletAccess } from '../../common/utils/outlet-scope.util';
import { BootstrapService } from './bootstrap.service';

// Tablet melapor (bootstrap) tiap 5 menit; 10 menit tanpa laporan = terputus
const ONLINE_WINDOW_MS = 10 * 60_000;
const RECENT_EVENTS = 30;

/**
 * Pantauan tablet absen untuk web admin: status tablet, papan yang sama dengan layar tablet
 * (dari data server, tanpa data wajah) dan absen terbaru yang diterima server.
 */
@Injectable()
export class MonitorService {
  constructor(
    private prisma: PrismaService,
    private bootstrap: BootstrapService,
  ) {}

  async outlet(actor: AuthUser, outletId: string) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id: outletId }, select: { id: true, name: true } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    assertOutletAccess(actor, outletId, 'Anda hanya bisa memantau tablet cabang Anda');
    const now = Date.now();
    const [devices, events, board] = await Promise.all([
      this.prisma.attendanceDevice.findMany({
        where: { outletId, revokedAt: null },
        select: { id: true, name: true, pairedAt: true, lastSeenAt: true, pendingCount: true, pendingReportedAt: true },
        orderBy: { pairedAt: 'asc' },
      }),
      this.prisma.attendanceEvent.findMany({
        where: { outletId },
        orderBy: { receivedAt: 'desc' },
        take: RECENT_EVENTS,
        select: {
          id: true,
          type: true,
          method: true,
          effectiveTime: true,
          receivedAt: true,
          status: true,
          photoPath: true,
          device: { select: { name: true } },
          employee: { select: { fullName: true } },
        },
      }),
      this.bootstrap.build(outletId),
    ]);
    return {
      outlet,
      serverTime: new Date(now).toISOString(),
      devices: devices.map((d) => ({ ...d, online: !!d.lastSeenAt && now - d.lastSeenAt.getTime() < ONLINE_WINDOW_MS })),
      events,
      // Data wajah dan PIN tidak pernah keluar ke web admin
      board: { ...board, roster: board.roster.map((r) => ({ ...r, embeddings: [], hasPin: false })) },
    };
  }
}
