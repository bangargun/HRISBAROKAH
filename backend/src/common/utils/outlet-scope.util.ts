import { ForbiddenException } from '@nestjs/common';
import { User, UserRole } from '@prisma/client';

/** User hasil JwtStrategy.validate (beserta profil karyawannya, bila ada). */
export type AuthUser = User & { profile?: { outletId: string } | null };

function ownOutletId(actor: AuthUser): string {
  const outletId = actor.profile?.outletId;
  if (!outletId) {
    throw new ForbiddenException('Akun Store Manager belum terhubung ke outlet');
  }
  return outletId;
}

/**
 * Cabang yang diizinkan Super Admin untuk akun admin ini (Hak Akses → Penugasan Peran),
 * atau null bila boleh semua cabang. Super Admin, Kepala Cabang dan kru tidak memakai daftar ini.
 */
export function allowedOutlets(actor: Pick<User, 'role'> & { outletScope?: string[] } | null | undefined): string[] | null {
  if (!actor || actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.STORE_MANAGER || actor.role === UserRole.EMPLOYEE) return null;
  return actor.outletScope?.length ? actor.outletScope : null;
}

/** Filter cabang untuk Prisma: satu id, beberapa id, atau undefined (semua). */
export type OutletFilter = string | { in: string[] } | undefined;

/**
 * Outlet yang boleh dibaca: Store Manager selalu dikunci ke outletnya sendiri, admin yang
 * dibatasi hanya ke cabang izinnya, peran lain memakai filter yang diminta (atau semua outlet).
 */
export function scopedOutletId(actor: AuthUser, filter?: OutletFilter): OutletFilter {
  // Hanya id tunggal dari permintaan yang dihormati; daftar selalu dihitung di sini
  const requested = typeof filter === 'string' ? filter : undefined;
  if (actor.role === UserRole.STORE_MANAGER) return ownOutletId(actor);
  const allowed = allowedOutlets(actor);
  if (!allowed) return requested;
  if (requested) {
    if (!allowed.includes(requested)) throw new ForbiddenException('Anda tidak punya izin untuk cabang ini');
    return requested;
  }
  return { in: allowed };
}

/** Menolak Store Manager (atau admin yang dibatasi) yang mengakses data milik outlet lain. */
export function assertOutletAccess(actor: AuthUser, outletId: string, message: string) {
  if (actor.role === UserRole.STORE_MANAGER && ownOutletId(actor) !== outletId) {
    throw new ForbiddenException(message);
  }
  const allowed = allowedOutlets(actor);
  if (allowed && !allowed.includes(outletId)) throw new ForbiddenException(message);
}

/** Tidak boleh mengurus data milik sendiri (pengajuan, baris gaji), kecuali Super Admin. */
export function assertNotOwn(actor: { id: string; role: UserRole }, ownerUserId: string | null | undefined, message: string) {
  if (actor.role !== UserRole.SUPER_ADMIN && ownerUserId === actor.id) {
    throw new ForbiddenException(message);
  }
}
