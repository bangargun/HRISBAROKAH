import { Module } from '@nestjs/common';
import { PayrollController } from './payroll.controller';
import { MyPayslipsController, PayslipFileController } from './my-payslips.controller';
import { KpiController } from './kpi.controller';
import { CrewKpiModule } from '../crew-kpi/crew-kpi.module';
import { PayrollService } from './payroll.service';

@Module({
  imports: [CrewKpiModule],
  controllers: [MyPayslipsController, PayslipFileController, KpiController, PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
