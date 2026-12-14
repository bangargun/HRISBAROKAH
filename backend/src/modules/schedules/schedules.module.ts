import { Module } from '@nestjs/common';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';
import { ScheduleFillService } from './schedule-fill.service';

@Module({
  controllers: [SchedulesController],
  providers: [SchedulesService, ScheduleFillService],
  exports: [ScheduleFillService],
})
export class SchedulesModule {}
