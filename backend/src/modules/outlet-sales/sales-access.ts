import { UserRole } from '@prisma/client';
import { roleAccess } from '../../common/guards/role-access.store';
import { AuthUser } from '../../common/utils/outlet-scope.util';

/** Pimpinan yang boleh melihat omzet. */
export const SALES_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.AREA_MANAGER, UserRole.ASST_SPV_PRODUCTION, UserRole.ASST_SPV_SERVICE];

/** Aturan yang sama dengan RolesGuard untuk /outlet-sales, dipakai layar lain yang ikut memuat angka omzet. */
export const seesSales = (user: AuthUser) =>
  user.role === UserRole.SUPER_ADMIN || (roleAccess.get(user.role, 'outlet-sales', false) ?? SALES_ROLES.includes(user.role));
