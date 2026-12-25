import { Body, Controller, Post, Get, GoneException, Query, UseGuards } from '@nestjs/common';
import { OfficeClockDto } from './attendance.dto';
import { AttendanceService } from './attendance.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';
import { scopedOutletId } from '../../common/utils/outlet-scope.util';

@UseGuards(JwtAuthGuard)
@Controller('attendance')
export class AttendanceController {
  constructor(private attendanceService: AttendanceService) {}

  @Get('today')
  async getTodayStatus(@CurrentUser('id') userId: string) {
    return this.attendanceService.getTodayStatus(userId);
  }

  /**
   * Absen HP hanya untuk staf cabang Kantor (lokasi dalam radius kantor + selfie cocok wajah).
   * Kru resto tetap mendapat 410 "Absen hanya lewat tablet cabang".
   */
  @Post('clock-in')
  async clockIn(@CurrentUser('id') userId: string, @Body() dto: OfficeClockDto) {
    return this.attendanceService.officeClockIn(userId, dto);
  }

  @Post('clock-out')
  async clockOut(@CurrentUser('id') userId: string, @Body() dto: OfficeClockDto) {
    return this.attendanceService.officeClockOut(userId, dto);
  }

  /** Istirahat lewat HP ditutup untuk semua (staf Kantor tidak punya istirahat). */
  @Post(['break/start', 'break/end'])
  phoneBreakClosed() {
    throw new GoneException('Absen hanya lewat tablet cabang');
  }

  @Get('history')
  async getHistory(
    @CurrentUser('id') userId: string,
    @Query('month') month?: string,
    @Query('year') year?: string,
  ) {
    return this.attendanceService.getHistory(
      userId,
      month ? parseInt(month, 10) : undefined,
      year ? parseInt(year, 10) : undefined,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.STORE_MANAGER, UserRole.AREA_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get('admin/daily-report')
  async getDailyReport(
    @CurrentUser() user,
    @Query('outletId') outletId?: string,
    @Query('date') date?: string,
  ) {
    return this.attendanceService.getAdminDailyReport(scopedOutletId(user, outletId), date);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.STORE_MANAGER, UserRole.AREA_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get('admin/roster')
  async getRoster(@CurrentUser() user, @Query('outletId') outletId?: string, @Query('date') date?: string) {
    return this.attendanceService.getAdminRoster(scopedOutletId(user, outletId), date);
  }

  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.STORE_MANAGER, UserRole.AREA_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get('admin/monthly')
  async getMonthly(@CurrentUser() user, @Query('outletId') outletId?: string, @Query('month') month?: string, @Query('by') by?: string) {
    return this.attendanceService.getMonthlyRecap(scopedOutletId(user, outletId), month, by === 'period');
  }
}
