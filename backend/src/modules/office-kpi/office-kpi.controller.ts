import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { ManualVisitDto, OfficeKpiQueryDto, SaveOfficeKpiDto, VisitDto } from './office-kpi.dto';
import { OfficeKpiService } from './office-kpi.service';
import { OfficeVisitsService } from './office-visits.service';

/** KPI admin Kantor. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
@Controller('office-kpi')
export class OfficeKpiController {
  constructor(private service: OfficeKpiService, private visits: OfficeVisitsService) {}

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER)
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: OfficeKpiQueryDto) {
    return this.service.list(user, q.year, q.month);
  }

  @Get('settings')
  settings() {
    return this.service.settingsForm();
  }

  @Put('settings')
  save(@CurrentUser() user: AuthUser, @Body() dto: SaveOfficeKpiDto) {
    return this.service.save(user, dto);
  }

  @Post('visits')
  addVisit(@CurrentUser() user: AuthUser, @Body() dto: ManualVisitDto) {
    return this.visits.addManual(user, dto);
  }

  @Delete('visits/:id')
  removeVisit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.visits.removeManual(user, id);
  }
}

/** Kunjungan dan nilai milik akun yang login (aplikasi HP). */
@UseGuards(JwtAuthGuard)
@Controller('my-office-kpi')
export class MyOfficeKpiController {
  constructor(private service: OfficeKpiService, private visits: OfficeVisitsService) {}

  @Get()
  mine(@CurrentUser('id') userId: string) {
    return this.service.mine(userId);
  }

  @Post('visit/start')
  @HttpCode(200)
  start(@CurrentUser('id') userId: string, @Body() dto: VisitDto) {
    return this.visits.start(userId, dto);
  }

  @Post('visit/end')
  @HttpCode(200)
  end(@CurrentUser('id') userId: string, @Body() dto: VisitDto) {
    return this.visits.end(userId, dto);
  }
}
