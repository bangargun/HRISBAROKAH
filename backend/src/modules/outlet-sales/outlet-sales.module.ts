import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { KpiModule } from '../kpi/kpi.module';
import { MrisClient } from './mris.client';
import { OutletSalesController } from './outlet-sales.controller';
import { OutletSalesService } from './outlet-sales.service';

@Module({
  imports: [AttendanceModule, KpiModule],
  controllers: [OutletSalesController],
  providers: [OutletSalesService, MrisClient],
})
export class OutletSalesModule {}
