import { Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PayrollService } from './payroll.service';
import { sendPdf } from './payroll.controller';

/** Slip gaji milik karyawan yang login (aplikasi HP). Hanya gaji yang sudah difinalkan. */
@UseGuards(JwtAuthGuard)
@Controller('payroll/my')
export class MyPayslipsController {
  constructor(private payrollService: PayrollService) {}

  /** Gaji dan KPI bulan berjalan, dihitung ulang setiap dibuka; peringkat KPI cabang sendiri. */
  @Get('current')
  current(@CurrentUser('id') userId: string) {
    return this.payrollService.myCurrent(userId);
  }

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.payrollService.myPayslips(userId);
  }

  /** Tautan PDF slip final (dibuka di browser HP, tanpa token). */
  @Post(':id/slip-link')
  slipLink(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.mySlipLink(userId, id);
  }
}

/** PDF slip lewat tautan bertanda tangan (tanpa login). */
@Controller('payroll/slip')
export class PayslipFileController {
  constructor(private payrollService: PayrollService) {}

  @Get(':id/file')
  async file(@Param('id', ParseUUIDPipe) id: string, @Query('exp') exp: string, @Query('sig') sig: string, @Res() res: Response) {
    sendPdf(res, await this.payrollService.signedSlip(id, exp, sig));
  }
}
