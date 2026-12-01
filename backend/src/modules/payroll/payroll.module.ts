import { Module } from '@nestjs/common';
import { PayrollController } from './payroll.controller';
import { MyPayslipsController, PayslipFileController } from './my-payslips.controller';
import { KpiController } from './kpi.controller';
import { PayrollService } from './payroll.service';

@Module({
  controllers: [MyPayslipsController, PayslipFileController, KpiController, PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
