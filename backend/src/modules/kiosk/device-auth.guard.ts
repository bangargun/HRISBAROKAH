import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { assertOutletAccess } from '../../common/utils/outlet-scope.util';

export interface DeviceContext {
  deviceId: string;
  outletId: string;
  /** Mode pengawas: akun Super Admin / HR / Supervisor yang membuka tablet cabang ini dari perangkatnya sendiri */
  supervisor?: { userId: string; fullName: string };
}

export const hashDeviceToken = (token: string) => createHash('sha256').update(token).digest('hex');

const LAST_SEEN_INTERVAL_MS = 60_000;
const SUPERVISOR_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER];
const SUPERVISOR_OK = 'kioskSupervisorOk';

/** Rute tablet yang boleh dibuka mode pengawas (melihat, rekapan, atur istirahat). Rute lain, termasuk absen, ditolak. */
export const SupervisorAllowed = () => SetMetadata(SUPERVISOR_OK, true);

/**
 * Autentikasi tablet: Authorization: Bearer <token perangkat>. Mode pengawas: Bearer <token login web>
 * dan X-Kiosk-Outlet: <id cabang>, hanya Super Admin / HR / Supervisor, cabang sesuai izinnya.
 */
@Injectable()
export class DeviceAuthGuard implements CanActivate {
  private jwt = new JwtService();

  constructor(
    private prisma: PrismaService,
    private reflector: Reflector,
    private config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    const match = header?.match(/^Bearer\s+(\S+)$/i);
    if (!match) throw new UnauthorizedException('Tablet belum terpasang');

    const outletHeader = req.headers['x-kiosk-outlet'];
    if (typeof outletHeader === 'string' && outletHeader) {
      const allowed = this.reflector.getAllAndOverride<boolean>(SUPERVISOR_OK, [context.getHandler(), context.getClass()]);
      req.device = await this.supervisor(match[1], outletHeader);
      if (!allowed) throw new ForbiddenException('Mode pengawas hanya untuk melihat; absen dan pengajuan kru dilakukan di tablet cabang');
      return true;
    }

    const device = await this.prisma.attendanceDevice.findUnique({
      where: { tokenHash: hashDeviceToken(match[1]) },
    });
    if (!device || device.revokedAt) {
      throw new UnauthorizedException('Tablet tidak terdaftar atau sudah dicabut');
    }

    // Cukup sekali per menit agar tidak menulis di setiap permintaan
    const now = new Date();
    await this.prisma.attendanceDevice.updateMany({
      where: {
        id: device.id,
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(now.getTime() - LAST_SEEN_INTERVAL_MS) } }],
      },
      data: { lastSeenAt: now },
    });

    req.device = { deviceId: device.id, outletId: device.outletId } satisfies DeviceContext;
    return true;
  }

  /** Pemeriksaan sama dengan JwtStrategy, ditambah peran pengawas dan izin cabang. */
  private async supervisor(token: string, outletId: string): Promise<DeviceContext> {
    let payload: { sub: string; iat?: number };
    try {
      payload = this.jwt.verify(token, { secret: this.config.getOrThrow<string>('JWT_SECRET') });
    } catch {
      throw new UnauthorizedException('Sesi pengawas berakhir. Silakan masuk lagi.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { profile: { select: { outletId: true, fullName: true } } } });
    if (!user || !user.isActive) throw new UnauthorizedException('Akun tidak ditemukan atau tidak aktif');
    if (user.passwordChangedAt && (payload.iat ?? 0) < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      throw new UnauthorizedException('Password sudah diganti. Silakan masuk lagi.');
    }
    if (!SUPERVISOR_ROLES.includes(user.role)) throw new ForbiddenException('Mode pengawas hanya untuk Super Admin, HR, dan Supervisor');
    if (!/^[0-9a-f-]{36}$/i.test(outletId) || !(await this.prisma.outlet.count({ where: { id: outletId } }))) {
      throw new ForbiddenException('Cabang tidak ditemukan');
    }
    assertOutletAccess(user, outletId, 'Anda tidak punya izin untuk cabang ini');
    return { deviceId: '', outletId, supervisor: { userId: user.id, fullName: user.profile?.fullName ?? user.username } };
  }
}

export const CurrentDevice = createParamDecorator((_data: unknown, ctx: ExecutionContext): DeviceContext | null => {
  return ctx.switchToHttp().getRequest().device ?? null;
});
