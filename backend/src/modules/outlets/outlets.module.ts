import { Module } from '@nestjs/common';
import { OutletsService } from './outlets.service';
import { OutletsController } from './outlets.controller';
import { AttendanceModule } from '../attendance/attendance.module';
import { ReligionModule } from '../religion/religion.module';

@Module({
  imports: [AttendanceModule, ReligionModule],
  controllers: [OutletsController],
  providers: [OutletsService],
  exports: [OutletsService],
})
export class OutletsModule {}
