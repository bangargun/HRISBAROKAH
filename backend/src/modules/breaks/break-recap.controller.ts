import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { parseDateParam } from '../../common/utils/business-date.util';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { sendPdf } from '../payroll/payroll.controller';
import { BreakRecapService } from './break-recap.service';
import { BreakCreateDto, BreakEditDto, BreakRecapQueryDto } from './break-roster.dto';

/** Rekap istirahat: dilihat Kepala Cabang (cabangnya), Supervisor, Keuangan, HR; diubah HR dan Super Admin. */
/** Asisten SPV Pelayanan hanya melihat. */
const VIEWERS = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE];

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
@Controller('break-recap')
export class BreakRecapController {
  constructor(private recap: BreakRecapService) {}

  @Roles(...VIEWERS)
  @Get()
  get(@CurrentUser() user: AuthUser, @Query() q: BreakRecapQueryDto) {
    return this.recap.recap(user, q.outletId, q.year, q.month);
  }

  @Roles(...VIEWERS)
  @Get('recap.pdf')
  async pdf(@CurrentUser() user: AuthUser, @Query() q: BreakRecapQueryDto, @Res() res: Response) {
    sendPdf(res, await this.recap.pdf(user, q.outletId, q.year, q.month, q.employeeId));
  }

  @Roles(...VIEWERS)
  @Get('attendances')
  attendances(@CurrentUser() user: AuthUser, @Query('outletId', ParseUUIDPipe) outletId: string, @Query('date') date: string) {
    return this.recap.attendancesOn(user, outletId, parseDateParam(date));
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Put(':breakId')
  update(@CurrentUser() user: AuthUser, @Param('breakId', ParseUUIDPipe) breakId: string, @Body() dto: BreakEditDto) {
    return this.recap.update(user, breakId, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: BreakCreateDto) {
    return this.recap.create(user, dto);
  }
}
