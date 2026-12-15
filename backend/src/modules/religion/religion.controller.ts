import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ReligionService } from './religion.service';

/** Jadwal sholat dan Al-Qur'an untuk semua pengguna yang login (aplikasi kru). */
@UseGuards(JwtAuthGuard)
@Controller()
export class ReligionController {
  constructor(private service: ReligionService) {}

  @Get('prayer-times/my')
  prayerTimes(@CurrentUser('id') userId: string) {
    return this.service.myPrayerTimes(userId);
  }

  // Daftar kabupaten/kota untuk pilihan wilayah jadwal sholat di Pengaturan Cabang
  @Get('prayer-times/cities')
  prayerCities() {
    return this.service.listPrayerCities();
  }

  @Get('quran')
  surahs() {
    return this.service.surahs();
  }

  @Get('quran/:number')
  surah(@Param('number', ParseIntPipe) number: number) {
    return this.service.surah(number);
  }
}
