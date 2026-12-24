import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { KpiModule } from '../kpi/kpi.module';
import { MrisModule } from './mris.module';
import { OutletSalesController } from './outlet-sales.controller';
import { OutletSalesService } from './outlet-sales.service';

@Module({
  imports: [AttendanceModule, KpiModule, MrisModule],
  controllers: [OutletSalesController],
  providers: [OutletSalesService],
})
export class OutletSalesModule {}
