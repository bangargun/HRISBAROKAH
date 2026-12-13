import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { BreaksModule } from '../breaks/breaks.module';
import { PayrollModule } from '../payroll/payroll.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [AttendanceModule, BreaksModule, PayrollModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
