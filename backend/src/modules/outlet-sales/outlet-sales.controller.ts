import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { OutletSalesService } from './outlet-sales.service';

/** Penjualan outlet dari MRIS untuk Dasbor: hanya pimpinan, hanya baca. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.AREA_MANAGER, UserRole.ASST_SPV_PRODUCTION, UserRole.ASST_SPV_SERVICE)
@Controller('outlet-sales')
export class OutletSalesController {
  constructor(private service: OutletSalesService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.service.overview(user, from, to);
  }

  @Get('compare')
  compare(@CurrentUser() user: AuthUser, @Query('aFrom') aFrom?: string, @Query('aTo') aTo?: string, @Query('bFrom') bFrom?: string, @Query('bTo') bTo?: string) {
    return this.service.compare(user, { aFrom, aTo, bFrom, bTo });
  }

  @Get('prices')
  prices(@CurrentUser() user: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.service.prices(user, from, to);
  }

  @Get('report')
  report(@CurrentUser() user: AuthUser) {
    return this.service.report(user);
  }
}
