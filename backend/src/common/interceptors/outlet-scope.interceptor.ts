import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { allowedOutlets, assertOutletAccess } from '../utils/outlet-scope.util';
import { moduleKey } from '../guards/role-access.store';

type Owner = { outletId?: string | null; employee?: { outletId: string } | null } | null;
const ofEmployee = { employee: { select: { outletId: true } } };

/** Cabang pemilik data yang dibuka lewat id, per fitur yang servicenya tidak memeriksanya sendiri. */
const OWNERS: Record<string, (prisma: PrismaService, id: string) => Promise<Owner>> = {
  'bank-changes': (p, id) => p.bankAccountChange.findUnique({ where: { id }, select: ofEmployee }),
  inspections: (p, id) => p.outletInspection.findUnique({ where: { id }, select: { outletId: true } }),
  'legal-docs': (p, id) => p.legalDocument.findUnique({ where: { id }, select: { outletId: true, ...ofEmployee } }),
  requests: (p, id) => p.employeeRequest.findUnique({ where: { id }, select: ofEmployee }),
  sanctions: (p, id) => p.sanction.findUnique({ where: { id }, select: ofEmployee }),
};
const OTHER_OUTLET = 'Data ini milik cabang di luar wewenang Anda';

/**
 * Admin yang dibatasi ke beberapa cabang tidak boleh menyebut cabang lain di permintaan:
 * outletId di path, query atau body (mis. gaji, pengaturan gaji, tambah karyawan), dan :id di /outlets.
 * Data yang diambil per id dicek lewat OWNERS di atas, atau di service (baris gaji, karyawan). Surat edaran
 * tidak punya cabang, jadi boleh dibuka semua admin.
 */
@Injectable()
export class OutletScopeInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    const allowed = allowedOutlets(req.user);
    if (!allowed && req.user?.role !== UserRole.STORE_MANAGER) return next.handle();

    const base = moduleKey(this.reflector.get(PATH_METADATA, context.getClass()));
    const owner = req.params?.id ? await OWNERS[base]?.(this.prisma, req.params.id) : null;
    const outletId = owner?.outletId ?? owner?.employee?.outletId;
    if (outletId) assertOutletAccess(req.user, outletId, OTHER_OUTLET);

    // Dokumen pribadi karyawan, dan surat baru untuk seorang karyawan
    const employeeId = base === 'employees/:employeeId/documents' ? req.params.employeeId : base === 'legal-docs' ? req.body?.employeeId : undefined;
    if (typeof employeeId === 'string') {
      const employee = await this.prisma.employeeProfile.findUnique({ where: { id: employeeId }, select: { outletId: true } });
      if (employee) assertOutletAccess(req.user, employee.outletId, OTHER_OUTLET);
    }
    if (!allowed) return next.handle();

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
