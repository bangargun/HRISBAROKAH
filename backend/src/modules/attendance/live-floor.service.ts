import { Injectable } from '@nestjs/common';
import { OutletKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { matchShops } from '../outlet-sales/match-shops';
import { MrisClient } from '../outlet-sales/mris.client';
import { seesSales } from '../outlet-sales/sales-access';

/** Ruang makan di Live Presensi: meja, pesanan terbuka, dan pembayaran dari MRIS. Angka uang hanya untuk yang boleh melihat omzet. */
@Injectable()
export class LiveFloorService {
  constructor(
    private prisma: PrismaService,
    private mris: MrisClient,
  ) {}

  async now(actor: AuthUser) {
    const scope = scopedOutletId(actor);
    const [floor, outlets] = await Promise.all([
      this.mris.floor(),
      this.prisma.outlet.findMany({ where: { kind: OutletKind.RESTO, isActive: true }, select: { id: true, name: true } }),
    ]);
    const money = seesSales(actor);
    const shops = matchShops(floor.outlets.map((o) => o.outlet), outlets);
    return {
      outlets: floor.outlets.flatMap((o) => {
        const id = shops.find((s) => s.mris === o.outlet)?.outletId;
        if (!id || (scope && id !== scope)) return [];
        return [
          {
            id,
            tables: o.tables,
            orders: o.orders.map((b) => ({ ...b, amount: money ? b.amount : null })),
            payments: o.payments.map((p) => ({ ...p, amount: money ? p.amount : null })),
            sales: money ? o.sales : null,
          },
        ];
      }),
    };
  }
}
