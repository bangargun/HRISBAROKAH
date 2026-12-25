import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private dashboard: DashboardService) {}

  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get()
  async summary(@CurrentUser() user, @Query('from') from?: string, @Query('to') to?: string, @Query('outletId') outletId?: string) {
    return this.dashboard.summary(user, from, to, outletId);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get('calendar')
  async calendar(@CurrentUser() user, @Query('from') from?: string, @Query('to') to?: string, @Query('outletId') outletId?: string) {
    return this.dashboard.calendar(user, from, to, outletId);
  }
}
