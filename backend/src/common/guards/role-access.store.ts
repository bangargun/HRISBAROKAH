import { UserRole } from '@prisma/client';

/**
 * Pengecualian hak akses per peran (tabel RoleAccessOverride), disimpan di memori agar
 * RolesGuard tidak membaca database di setiap permintaan. Diisi ulang oleh AccessService.
 * shortcut: satu proses API (PM2 fork); bila API dijalankan beberapa proses, ganti dengan cache bersama.
 */
const overrides = new Map<string, boolean>();
const key = (role: UserRole, module: string, write: boolean) => `${role}|${module}|${write ? 'W' : 'R'}`;

export const roleAccess = {
  replaceAll(rows: { role: UserRole; module: string; write: boolean; allowed: boolean }[]) {
    overrides.clear();
    for (const r of rows) overrides.set(key(r.role, r.module, r.write), r.allowed);
  },
  /** true/false bila diatur Super Admin; undefined = ikuti aturan bawaan. */
  get: (role: UserRole, module: string, write: boolean) => overrides.get(key(role, module, write)),
};

/** Fitur yang tidak bisa diatur: Hak akses sendiri (mencegah terkunci atau menaikkan hak sendiri). */
export const LOCKED_MODULES = new Set(['access']);
export const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Kunci fitur = path controller (tanpa garis miring di tepi), sama dengan Matriks Peran. */
export function moduleKey(meta: string | string[] | undefined) {
  return (Array.isArray(meta) ? meta[0] : meta ?? '').replace(/^\/+|\/+$/g, '');
}
