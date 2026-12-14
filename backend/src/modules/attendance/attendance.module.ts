import { Module } from '@nestjs/common';
import { BreaksModule } from '../breaks/breaks.module';
import { AttendanceService } from './attendance.service';
import { AttendanceController } from './attendance.controller';
import { CorrectionsController } from './corrections.controller';
import { CorrectionsService } from './corrections.service';
import { ManualAttendanceController } from './manual-attendance.controller';
import { ManualAttendanceService } from './manual-attendance.service';

@Module({
  imports: [BreaksModule],
  controllers: [AttendanceController, CorrectionsController, ManualAttendanceController],
  providers: [AttendanceService, CorrectionsService, ManualAttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
