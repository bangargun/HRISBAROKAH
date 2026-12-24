import { PrismaService } from '../../prisma/prisma.service';

export interface OutletHead { id: string; userId: string; fullName: string }

/** Kepala Cabang tiap cabang: yang tercatat di data Cabang; bila kosong, karyawan aktif berperan STORE_MANAGER. */
export async function headsOf(prisma: PrismaService, outletIds: string[]): Promise<Map<string, OutletHead[]>> {
  const person = { id: true, userId: true, fullName: true } as const;
  const outlets = await prisma.outlet.findMany({
    where: { id: { in: outletIds } },
    select: { id: true, manager: { select: person }, employees: { where: { user: { role: 'STORE_MANAGER', isActive: true } }, select: person, orderBy: { fullName: 'asc' } } },
  });
  return new Map(outlets.map((o) => [o.id, o.manager ? [o.manager] : o.employees]));
}
