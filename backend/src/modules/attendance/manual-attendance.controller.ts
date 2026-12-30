import { Body, Controller, Get, Put, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ManualAttendanceService } from './manual-attendance.service';
import { SaveManualDaysDto, SaveTodayDto, SetAutoStartDto } from './manual-attendance.dto';
import { attendanceAutoStart } from '../../common/utils/manual-attendance.util';
import { scopedOutletId } from '../../common/utils/outlet-scope.util';
import { parseDateParam } from '../../common/utils/business-date.util';
import { PrismaService } from '../../prisma/prisma.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('attendance-manual')
export class ManualAttendanceController {
  constructor(
    private service: ManualAttendanceService,
    private prisma: PrismaService,
  ) {}

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get('start')
  async start() {
    return { autoStart: await attendanceAutoStart(this.prisma) };
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Put('start')
  setStart(@CurrentUser() user, @Body() dto: SetAutoStartDto) {
    return this.service.setAutoStart(user.id, dto.date);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get('day')
  day(@CurrentUser() user, @Query('date') date: string, @Query('outletId') outletId?: string) {
    return this.service.day(scopedOutletId(user, outletId), parseDateParam(date));
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE)
  @Get()
  grid(@CurrentUser() user, @Query('outletId') outletId: string, @Query('month') month?: string, @Query('by') by?: string) {
    return this.service.grid(user, outletId, month, by === 'period');
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Put('today')
  saveToday(@CurrentUser() user, @Body() dto: SaveTodayDto) {
    return this.service.saveToday(user, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Put()
  save(@CurrentUser() user, @Body() dto: SaveManualDaysDto) {
    return this.service.save(user, dto);
  }
}
