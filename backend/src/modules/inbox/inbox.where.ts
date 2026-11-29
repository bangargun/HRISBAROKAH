import { InboxKind, Prisma } from '@prisma/client';

/** Pengumuman yang sedang tayang untuk cabang ini (atau semua cabang). */
export function liveAnnouncementWhere(outletId: string | null, now = new Date()): Prisma.InboxMessageWhereInput {
  return {
    kind: InboxKind.ANNOUNCEMENT,
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    AND: [{ OR: [{ outletIds: { isEmpty: true } }, ...(outletId ? [{ outletIds: { has: outletId } }] : [])] }],
  };
}
