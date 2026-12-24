import { Body, Controller, Get, HttpCode, Post, Put, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { KpiService } from './kpi.service';
import { KpiMonthDto, KpiSheetActionDto, KpiSheetQueryDto, SaveKpiEntriesDto, SaveKpiIndicatorsDto, SaveOmzetTargetsDto } from './kpi.dto';

/** KPI 2027: scorecard Perusahaan, Departemen, Kepala Cabang. Aturan isi/kunci/validasi per peran ada di KpiService. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
@Controller('kpi-scorecards')
export class KpiScorecardsController {
  constructor(private service: KpiService) {}

  @Roles(UserRole.SUPER_ADMIN, UserRole.OWNER, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: KpiMonthDto) {
    return this.service.summary(user, q.year, q.month);
  }

  @Get('indicators')
  indicators(@Query('scorecard') scorecard?: string) {
    return this.service.indicators(scorecard);
  }

  @Put('indicators')
  saveIndicators(@CurrentUser() user: AuthUser, @Body() dto: SaveKpiIndicatorsDto) {
    return this.service.saveIndicators(user, dto);
  }

  @Get('sheet')
  sheet(@CurrentUser() user: AuthUser, @Query() q: KpiSheetQueryDto) {
    return this.service.sheet(user, q);
  }

  @Put('sheet')
  save(@CurrentUser() user: AuthUser, @Body() dto: SaveKpiEntriesDto) {
    return this.service.saveEntries(user, dto);
  }

  @Put('omzet-targets')
  saveOmzetTargets(@CurrentUser() user: AuthUser, @Body() dto: SaveOmzetTargetsDto) {
    return this.service.saveOmzetTargets(user, dto);
  }

  @Post('sheet/action')
  @HttpCode(200)
  act(@CurrentUser() user: AuthUser, @Body() dto: KpiSheetActionDto) {
    return this.service.act(user, dto);
  }
}
