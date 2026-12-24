import { Module } from '@nestjs/common';
import { MrisModule } from '../outlet-sales/mris.module';
import { PayrollModule } from '../payroll/payroll.module';
import { KpiScorecardsController } from './kpi.controller';
import { KpiService } from './kpi.service';

@Module({
  imports: [PayrollModule, MrisModule],
  controllers: [KpiScorecardsController],
  providers: [KpiService],
  exports: [KpiService],
})
export class KpiModule {}
