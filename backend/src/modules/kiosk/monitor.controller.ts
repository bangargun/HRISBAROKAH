import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MonitorService } from './monitor.service';

/** Pantau Tablet di web admin. Kepala cabang hanya cabangnya sendiri. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
@Controller('kiosk-monitor')
export class MonitorController {
  constructor(private monitor: MonitorService) {}

  @Get(':outletId')
  outlet(@CurrentUser() user, @Param('outletId', ParseUUIDPipe) outletId: string) {
    return this.monitor.outlet(user, outletId);
  }
}
