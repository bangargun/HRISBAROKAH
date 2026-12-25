import { Module } from '@nestjs/common';
import { BreaksModule } from '../breaks/breaks.module';
import { MrisModule } from '../outlet-sales/mris.module';
import { AttendanceService } from './attendance.service';
import { AttendanceController } from './attendance.controller';
import { CorrectionsController } from './corrections.controller';
import { CorrectionsService } from './corrections.service';
import { LateAlertsService } from './late-alerts.service';
import { LiveAttendanceController } from './live-attendance.controller';
import { LiveAttendanceService } from './live-attendance.service';
import { LiveFloorService } from './live-floor.service';
import { ManualAttendanceController } from './manual-attendance.controller';
import { ManualAttendanceService } from './manual-attendance.service';

@Module({
  imports: [BreaksModule, MrisModule],
  controllers: [AttendanceController, CorrectionsController, ManualAttendanceController, LiveAttendanceController],
  providers: [AttendanceService, CorrectionsService, ManualAttendanceService, LiveAttendanceService, LiveFloorService, LateAlertsService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
