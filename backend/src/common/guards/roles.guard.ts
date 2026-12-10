import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { PATH_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { LOCKED_MODULES, WRITE_METHODS, moduleKey, roleAccess } from './role-access.store';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }
    const { user, method } = context.switchToHttp().getRequest();
    if (!user) {
      return false;
    }
    if (user.role === UserRole.SUPER_ADMIN) {
      return true; // Super admin has access to everything
    }
    // Pengaturan Super Admin di Matriks Peran menimpa aturan bawaan per fitur (Lihat / Ubah)
    const feature = moduleKey(this.reflector.get(PATH_METADATA, context.getClass()));
    const override = LOCKED_MODULES.has(feature) ? undefined : roleAccess.get(user.role, feature, WRITE_METHODS.has(method));
    return override ?? requiredRoles.includes(user.role);
  }
}
