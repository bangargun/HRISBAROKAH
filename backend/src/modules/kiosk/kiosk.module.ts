import { Module } from '@nestjs/common';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';
import { DeviceAuthGuard } from './device-auth.guard';
import { BootstrapService } from './bootstrap.service';
import { KioskController } from './kiosk.controller';
import { EventsService } from './events.service';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';
import { AttendanceModule } from '../attendance/attendance.module';
import { RequestsModule } from '../requests/requests.module';
import { BreaksModule } from '../breaks/breaks.module';
import { WorshipModule } from '../worship/worship.module';
import { PayrollModule } from '../payroll/payroll.module';
import { KioskRequestsService } from './requests.service';
import { MonitorController } from './monitor.controller';
import { MonitorService } from './monitor.service';
import { OutletRecapService } from './outlet-recap.service';
import { PhoneAttendanceController } from './phone-attendance.controller';

@Module({
  imports: [AttendanceModule, RequestsModule, BreaksModule, PayrollModule, WorshipModule],
  controllers: [DevicesController, KioskController, ReviewController, MonitorController, PhoneAttendanceController],
  providers: [DevicesService, DeviceAuthGuard, BootstrapService, EventsService, ReviewService, KioskRequestsService, MonitorService, OutletRecapService],
  exports: [DevicesService, DeviceAuthGuard],
})
export class KioskModule {}
