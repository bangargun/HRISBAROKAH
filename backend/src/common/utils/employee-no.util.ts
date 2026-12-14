import { Prisma } from '@prisma/client';

/** Nomor induk berikutnya: BKN + 2 digit tahun bergabung + urut 3 digit (BKN26001). */
export async function nextEmployeeNo(tx: Prisma.TransactionClient, joinDate: Date): Promise<string> {
  const prefix = `BKN${String(joinDate.getUTCFullYear()).slice(2)}`;
  const rows = await tx.employeeProfile.findMany({ where: { employeeNo: { startsWith: prefix } }, select: { employeeNo: true } });
  const last = Math.max(0, ...rows.map((r) => Number(r.employeeNo!.slice(prefix.length)) || 0));
  return prefix + String(last + 1).padStart(3, '0');
}
