import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { LateAlertsService } from './late-alerts.service';
import { LateContactDto } from './live-attendance.dto';
import { LiveAttendanceService } from './live-attendance.service';
import { LiveFloorService } from './live-floor.service';

/** Live Presensi untuk pimpinan. Kepala cabang hanya cabangnya sendiri. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.ASST_SPV_PRODUCTION, UserRole.ASST_SPV_SERVICE, UserRole.STORE_MANAGER)
@Controller('live-attendance')
export class LiveAttendanceController {
  constructor(
    private live: LiveAttendanceService,
    private floors: LiveFloorService,
    private late: LateAlertsService,
  ) {}

  @Get()
  now(@CurrentUser() user: AuthUser) {
    return this.live.now(user);
  }

  /** Terpisah dari data kru: MRIS yang sedang mati tidak ikut mematikan presensi. */
  @Get('floor')
  floor(@CurrentUser() user: AuthUser) {
    return this.floors.now(user);
  }

  /** Kru yang belum absen masuk atau belum kembali istirahat. */
  @Get('late')
  lateNow(@CurrentUser() user: AuthUser) {
    return this.late.list(user);
  }

  /** Pemilik hanya melihat, jadi tidak ada di sini. */
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.HR_ADMIN,
    UserRole.AREA_MANAGER,
    UserRole.ASST_SPV_PRODUCTION,
    UserRole.ASST_SPV_SERVICE,
    UserRole.STORE_MANAGER,
  )
  @Post('late/contact')
  contact(@CurrentUser() user: AuthUser, @Body() dto: LateContactDto) {
    return this.late.contact(user, dto.key);
  }
}
