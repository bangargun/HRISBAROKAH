import { Body, Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { allowedOutlets } from '../../common/utils/outlet-scope.util';
import { PayrollService } from './payroll.service';
import { OfficePayrollAdjustmentDto, PayrollAdjustmentDto, PayrollPeriodDto, PayrollYearMonthDto, UpdatePayrollSettingsDto } from './payroll.dto';

/** Kirim PDF slip sebagai unduhan. */
export function sendPdf(res: Response, file: { data: Buffer; fileName: string }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(file.data);
}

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
  async updateSettings(@CurrentUser() actor, @Body() dto: UpdatePayrollSettingsDto) {
    if (allowedOutlets(actor)) throw new ForbiddenException('Pengaturan Standar berlaku untuk semua cabang; hanya admin semua cabang yang bisa mengubahnya');
    return this.payrollService.updateSettings(actor.id, dto);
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

  /** Semua slip satu cabang dan periode sebagai satu PDF. */
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER)
  @Get('slips.pdf')
  async slipsPdf(@CurrentUser() actor, @Query() dto: PayrollPeriodDto, @Res() res: Response) {
    sendPdf(res, await this.payrollService.slipsPdf(dto, actor));
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER)
  @Get(':id/slip.pdf')
  async slipPdf(@CurrentUser() actor, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    sendPdf(res, await this.payrollService.slipPdf(actor, id));
  }

  /** Rekap semua cabang untuk satu bulan. */
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER)
  @Get('overview')
  async overview(@CurrentUser() actor, @Query() dto: PayrollYearMonthDto) {
    return this.payrollService.overview(actor, dto);
  }

  /** Penyesuaian manual satu draf gaji. */
  @Put(':id/adjustments')
  async adjust(@CurrentUser() actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PayrollAdjustmentDto) {
    return this.payrollService.adjust(actor, id, dto);
  }

  /** Isian manual gaji staf Kantor. */
  @Put(':id/office')
  async adjustOffice(@CurrentUser() actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OfficePayrollAdjustmentDto) {
    return this.payrollService.adjustOffice(actor, id, dto);
  }

  /** Keluarkan karyawan dari draf periode ini. */
  @Delete(':id')
  async exclude(@CurrentUser() actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.exclude(actor, id);
  }

  @Post('exclusions/:id/restore')
  async restore(@CurrentUser() actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.restore(actor, id);
  }

  // Supervisor hanya melihat (cabang yang dipegangnya); mengubah tetap HR/Keuangan/Super Admin
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.AREA_MANAGER)
  @Get()
  async list(@CurrentUser() actor, @Query() dto: PayrollPeriodDto) {
    return this.payrollService.list(dto, actor);
  }

  @Post('generate')
  async generate(@Body() dto: PayrollPeriodDto) {
    return this.payrollService.generate(dto);
  }

  @Post('finalize')
  async finalize(@CurrentUser() actor, @Body() dto: PayrollPeriodDto) {
    return this.payrollService.finalize(actor, dto);
  }

  // Menandai sudah ditransfer: urusan Keuangan
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE_ADMIN)
  @Post('mark-paid')
  async markPaid(@Body() dto: PayrollPeriodDto) {
    return this.payrollService.markPaid(dto);
  }
}
