import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { businessDateString, parseDateParam } from '../../common/utils/business-date.util';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { BreakRosterService } from './break-roster.service';
import { MoveRosterDto, RosterDateDto, SetBreakTimeDto, SimulateRosterDto } from './break-roster.dto';

/** Giliran istirahat cabang: dilihat dan diatur Kepala Cabang (cabangnya), Supervisor, HR, Super Admin. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
@Controller('break-roster')
export class BreakRosterController {
  constructor(private roster: BreakRosterService) {}

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post('resend-today')
  resendToday() {
    return this.roster.resendToday();
  }

  @Get(':outletId')
  get(@CurrentUser() user: AuthUser, @Param('outletId', ParseUUIDPipe) outletId: string, @Query('date') date?: string) {
    return this.roster.get(user, outletId, date ? parseDateParam(date) : businessDateString());
  }

  @Post(':outletId/regenerate')
  regenerate(@CurrentUser() user: AuthUser, @Param('outletId', ParseUUIDPipe) outletId: string, @Body() dto: RosterDateDto) {
    return this.roster.regenerate(user, outletId, parseDateParam(dto.date));
  }

  @Put(':outletId/move')
  move(@CurrentUser() user: AuthUser, @Param('outletId', ParseUUIDPipe) outletId: string, @Body() dto: MoveRosterDto) {
    return this.roster.move(user, outletId, parseDateParam(dto.date), dto.employeeId, dto.start);
  }

  /** Jam mulai–selesai istirahat satu kru hari itu; peringatan bila panjangnya beda dari durasi cabang. */
  @Put(':outletId/time')
  setTime(@CurrentUser() user: AuthUser, @Param('outletId', ParseUUIDPipe) outletId: string, @Body() dto: SetBreakTimeDto) {
    return this.roster.setTimeByUser(user, outletId, parseDateParam(dto.date), dto.employeeId, dto.start, dto.end);
  }

  @Post(':outletId/simulate')
  simulate(@CurrentUser() user: AuthUser, @Param('outletId', ParseUUIDPipe) outletId: string, @Body() dto: SimulateRosterDto) {
    const { date, ...settings } = dto;
    return this.roster.simulate(user, outletId, parseDateParam(date), settings);
  }

  @Post(':outletId/simulate/telegram')
  simulateTelegram(@CurrentUser() user: AuthUser, @Param('outletId', ParseUUIDPipe) outletId: string, @Body() dto: SimulateRosterDto) {
    const { date, ...settings } = dto;
    return this.roster.simulateToTelegram(user, outletId, parseDateParam(date), settings);
  }
}
