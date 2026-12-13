import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EventsService } from './events.service';
import { PhoneAttendanceDto } from './kiosk.dto';

/** Absen kru resto lewat HP, hanya bila cabang bertugas menyalakan absen HP. */
@UseGuards(JwtAuthGuard)
@Controller('attendance')
export class PhoneAttendanceController {
  constructor(private events: EventsService) {}

  @Post('phone')
  phone(@CurrentUser('id') userId: string, @Body() dto: PhoneAttendanceDto) {
    return this.events.phone(userId, dto.type, dto.photoBase64);
  }
}
