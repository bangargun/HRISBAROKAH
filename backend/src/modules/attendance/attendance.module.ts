import { Module } from '@nestjs/common';
import { BreaksModule } from '../breaks/breaks.module';
import { AttendanceService } from './attendance.service';
import { AttendanceController } from './attendance.controller';
import { CorrectionsController } from './corrections.controller';
import { CorrectionsService } from './corrections.service';

@Module({
  imports: [BreaksModule],
  controllers: [AttendanceController, CorrectionsController],
  providers: [AttendanceService, CorrectionsService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
