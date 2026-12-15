import { PrayerScheduleService } from './prayer-schedule.service';
import { Module } from '@nestjs/common';
import { ReligionController } from './religion.controller';
import { ReligionService } from './religion.service';

@Module({ controllers: [ReligionController], providers: [ReligionService, PrayerScheduleService], exports: [PrayerScheduleService] })
export class ReligionModule {}
