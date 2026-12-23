import { Module } from '@nestjs/common';
import { PayrollModule } from '../payroll/payroll.module';
import { KpiScorecardsController } from './kpi.controller';
import { KpiService } from './kpi.service';

@Module({
  imports: [PayrollModule],
  controllers: [KpiScorecardsController],
  providers: [KpiService],
  exports: [KpiService],
})
export class KpiModule {}
