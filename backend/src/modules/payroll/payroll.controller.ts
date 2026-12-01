import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PayrollService } from './payroll.service';
import { PayrollAdjustmentDto, PayrollPeriodDto, PayrollYearMonthDto, UpdatePayrollSettingsDto } from './payroll.dto';

// Gaji bersifat rahasia: hanya HR, Keuangan dan Super Admin
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN)
@Controller('payroll')
export class PayrollController {
  constructor(private payrollService: PayrollService) {}

  @Get('settings')
  async getSettings() {
    return this.payrollService.getSettings();
  }

  @Put('settings')
  async updateSettings(@CurrentUser('id') userId: string, @Body() dto: UpdatePayrollSettingsDto) {
    return this.payrollService.updateSettings(userId, dto);
  }

  /** Angka gaji per cabang: tabel perbandingan, lalu satu cabang (khusus atau Standar). */
  @Get('settings/outlets')
  async outletOverview() {
    return this.payrollService.outletSettingsOverview();
  }

  @Get('settings/outlets/:outletId')
  async outletSettings(@Param('outletId', ParseUUIDPipe) outletId: string) {
    return this.payrollService.outletSettings(outletId);
  }

  @Put('settings/outlets/:outletId')
  async updateOutletSettings(
    @CurrentUser('id') userId: string,
    @Param('outletId', ParseUUIDPipe) outletId: string,
    @Body() dto: UpdatePayrollSettingsDto,
  ) {
    return this.payrollService.updateOutletSettings(userId, outletId, dto);
  }

  @Delete('settings/outlets/:outletId')
  async resetOutletSettings(@Param('outletId', ParseUUIDPipe) outletId: string) {
    return this.payrollService.resetOutletSettings(outletId);
  }

  /** Rekap semua cabang untuk satu bulan. */
  @Get('overview')
  async overview(@Query() dto: PayrollYearMonthDto) {
    return this.payrollService.overview(dto);
  }

  /** Penyesuaian manual satu draf gaji. */
  @Put(':id/adjustments')
  async adjust(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PayrollAdjustmentDto) {
    return this.payrollService.adjust(id, dto);
  }

  /** Keluarkan karyawan dari draf periode ini. */
  @Delete(':id')
  async exclude(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.exclude(userId, id);
  }

  @Post('exclusions/:id/restore')
  async restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.restore(id);
  }

  @Get()
  async list(@Query() dto: PayrollPeriodDto) {
    return this.payrollService.list(dto);
  }

  @Post('generate')
  async generate(@Body() dto: PayrollPeriodDto) {
    return this.payrollService.generate(dto);
  }

  @Post('finalize')
  async finalize(@CurrentUser('id') userId: string, @Body() dto: PayrollPeriodDto) {
    return this.payrollService.finalize(userId, dto);
  }

  // Menandai sudah ditransfer: urusan Keuangan
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE_ADMIN)
  @Post('mark-paid')
  async markPaid(@Body() dto: PayrollPeriodDto) {
    return this.payrollService.markPaid(dto);
  }
}
