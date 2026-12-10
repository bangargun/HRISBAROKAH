import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { allowedOutlets } from '../utils/outlet-scope.util';
import { moduleKey } from '../guards/role-access.store';

/**
 * Admin yang dibatasi ke beberapa cabang tidak boleh menyebut cabang lain di permintaan:
 * outletId di path, query atau body (mis. gaji, pengaturan gaji, tambah karyawan), dan :id di /outlets.
 * Data yang diambil per id (baris gaji, karyawan) dicek terpisah di service.
 */
@Injectable()
export class OutletScopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    const allowed = allowedOutlets(req.user);
    if (!allowed) return next.handle();

    const base = moduleKey(this.reflector.get(PATH_METADATA, context.getClass()));
    if (base === 'outlets' && req.method === 'POST' && !req.params?.id) {
      throw new ForbiddenException('Hanya admin semua cabang yang bisa menambah cabang');
    }
    const named = [req.params?.outletId, req.query?.outletId, req.body?.outletId, base.startsWith('outlets') ? req.params?.id : undefined];
    for (const id of named) {
      if (typeof id === 'string' && id && !allowed.includes(id)) {
        throw new ForbiddenException('Anda tidak punya izin untuk cabang ini');
      }
    }
    return next.handle();
  }
}
