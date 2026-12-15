import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { addDays, businessDateString } from '../../common/utils/business-date.util';
import { indonesianZone, kemenagTimes } from './prayer.util';
import { PrayerScheduleService, cityLabel } from './prayer-schedule.service';

const QURAN_TIMEOUT_MS = 15_000;
const SURAH_COUNT = 114;

interface Ayah {
  n: number;
  arab: string;
  latin: string;
  id: string;
}

/** Jadwal sholat cabang kru dan Al-Qur'an (teks + terjemahan) untuk aplikasi kru. */
@Injectable()
export class ReligionService {
  private readonly logger = new Logger(ReligionService.name);
  private readonly quranBase: string;

  constructor(
    private prisma: PrismaService,
    private schedule: PrayerScheduleService,
    config: ConfigService,
  ) {
    this.quranBase = (config.get<string>('QURAN_API_BASE') || 'https://equran.id/api/v2').replace(/\/$/, '');
  }

  // ---------- Jadwal sholat ----------

  /**
   * Hari ini dan besok (untuk hitung mundur setelah Isya) di cabang kru: jadwal resmi Kemenag wilayah cabang,
   * atau dihitung dari titik lokasi bila wilayah belum dipilih.
   */
  async myPrayerTimes(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId },
      select: { outlet: { select: { name: true, city: true, latitude: true, longitude: true, prayerCityId: true, prayerCityName: true } } },
    });
    if (!profile) throw new NotFoundException('Profil karyawan tidak ditemukan');
    const { latitude, longitude, name, city, prayerCityId, prayerCityName } = profile.outlet;
    const today = businessDateString();
    const ymds = [today, addDays(today, 1)];
    if (prayerCityId) {
      const { zone, days } = await this.schedule.days(prayerCityId, ymds);
      return { outlet: name, location: cityLabel(prayerCityName ?? city ?? name), zone, method: 'Jadwal resmi Kemenag RI', days };
    }
    // 0,0 = titik cabang belum diatur: jadwalnya akan jatuh di Teluk Guinea (Subuh 11:30 WIB), jadi jangan ditampilkan
    if (!latitude && !longitude) throw new NotFoundException('Wilayah jadwal sholat cabang belum diatur');
    const zone = indonesianZone(longitude);
    const hhmm = (d: Date) =>
      new Intl.DateTimeFormat('en-GB', { timeZone: zone.tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    const day = (ymd: string) => {
      const t = kemenagTimes(latitude, longitude, ymd);
      return {
        date: ymd,
        times: Object.entries(t).map(([key, at]) => ({ key, at: at.toISOString(), time: hhmm(at) })),
      };
    };
    return {
      outlet: name,
      location: city || name,
      zone: zone.label,
      method: 'Kemenag RI (Subuh 20°, Isya 18°)',
      days: ymds.map(day),
    };
  }

  listPrayerCities() {
    return this.schedule.listCities();
  }

  // ---------- Al-Qur'an ----------

  private async fetchJson(path: string) {
    const res = await fetch(`${this.quranBase}${path}`, { signal: AbortSignal.timeout(QURAN_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { data: any };
  }

  /** Daftar surah. Diambil sekali dari equran.id lalu disimpan. */
  async surahs() {
    let rows = await this.prisma.quranSurah.findMany({
      select: { number: true, name: true, nameLatin: true, meaning: true, ayahCount: true, place: true },
      orderBy: { number: 'asc' },
    });
    if (rows.length < SURAH_COUNT) {
      let data: any[];
      try {
        data = (await this.fetchJson('/surat')).data;
      } catch (e) {
        this.logger.warn(`Daftar surah gagal diambil: ${(e as Error).message}`);
        throw new ServiceUnavailableException('Al-Qur\'an belum bisa dimuat. Coba lagi nanti.');
      }
      rows = data.map((s) => ({
        number: Number(s.nomor),
        name: String(s.nama),
        nameLatin: String(s.namaLatin),
        meaning: String(s.arti),
        ayahCount: Number(s.jumlahAyat),
        place: String(s.tempatTurun),
      }));
      await this.prisma.quranSurah.createMany({ data: rows, skipDuplicates: true });
    }
    return rows;
  }

  /** Satu surah lengkap; ayat diambil dari equran.id saat pertama dibuka, lalu disimpan. */
  async surah(number: number) {
    if (!Number.isInteger(number) || number < 1 || number > SURAH_COUNT) throw new BadRequestException('Nomor surah 1-114');
    await this.surahs();
    const row = await this.prisma.quranSurah.findUniqueOrThrow({ where: { number } });
    if (row.ayahs) return row;
    let data: any;
    try {
      data = (await this.fetchJson(`/surat/${number}`)).data;
    } catch (e) {
      this.logger.warn(`Surah ${number} gagal diambil: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Surah ini belum bisa dimuat. Coba lagi nanti.');
    }
    const ayahs: Ayah[] = (data.ayat as any[]).map((a) => ({
      n: Number(a.nomorAyat),
      arab: String(a.teksArab),
      latin: String(a.teksLatin),
      id: String(a.teksIndonesia),
    }));
    if (ayahs.length !== row.ayahCount) throw new ServiceUnavailableException('Data surah tidak lengkap. Coba lagi nanti.');
    return this.prisma.quranSurah.update({
      where: { number },
      data: { ayahs: ayahs as unknown as Prisma.InputJsonValue, fetchedAt: new Date() },
    });
  }
}
