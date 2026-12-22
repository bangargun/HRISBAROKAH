import { Body, Controller, Get, Param, ParseEnumPipe, Put, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SetRoleAccessDto } from './access.dto';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { AccessMatrixService } from './access-matrix.service';

/** Hak akses yang berlaku (baca-saja) dan siapa saja pemegang tiap peran. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
@Controller('access')
export class AccessController {
  constructor(
    private readonly matrixService: AccessMatrixService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('matrix')
  matrix() {
    return this.matrixService.matrix();
  }

  /** Super Admin mengatur akses satu peran (Lihat / Ubah per fitur). */
  @Roles(UserRole.SUPER_ADMIN)
  @Put('roles/:role')
  setRole(@Param('role', new ParseEnumPipe(UserRole)) role: UserRole, @Body() dto: SetRoleAccessDto, @CurrentUser('id') actorId: string) {
    return this.matrixService.setRoleAccess(role, dto.items, actorId);
  }

  /** Semua akun login: fitur yang disembunyikan untuk perannya (menu web admin). */
  @Roles()
  @Get('me')
  me(@CurrentUser('role') role: UserRole) {
    return { hidden: this.matrixService.hiddenFor(role), denied: this.matrixService.deniedFor(role) };
  }

  @Get('role-holders')
  async roleHolders() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        username: true,
        role: true,
        outletScope: true,
        profile: { select: { id: true, fullName: true, outlet: { select: { name: true } }, position: { select: { title: true } } } },
      },
      orderBy: { username: 'asc' },
    });
    return Object.values(UserRole).map((role) => ({
      role,
      users: users
        .filter((u) => u.role === role)
        .map((u) => ({
          id: u.id,
          username: u.username,
          employeeId: u.profile?.id ?? null,
          outletScope: u.outletScope,
          fullName: u.profile?.fullName ?? null,
          outletName: u.profile?.outlet?.name ?? null,
          positionTitle: u.profile?.position?.title ?? null,
        })),
    }));
  }
}
