import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { indonesianZone, kemenagTimes } from './prayer.util';

const TIMEOUT_MS = 10_000;
const KEYS = ['imsak', 'subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya'] as const;
const WITA = ['BALI', 'NUSA TENGGARA', 'KALIMANTAN SELATAN', 'KALIMANTAN TIMUR', 'KALIMANTAN UTARA', 'SULAWESI', 'GORONTALO'];
const WIT = ['MALUKU', 'PAPUA'];

export type PrayerCity = { id: string; name: string };
type Day = { date: string } & Record<(typeof KEYS)[number], string>;

/** Zona waktu dari nama provinsi jadwal Kemenag (jamnya sudah jam setempat). */
export function zoneOfRegion(region: string): { label: 'WIB' | 'WITA' | 'WIT'; offset: string } {
  const r = region.toUpperCase();
  if (WIT.some((p) => r.includes(p))) return { label: 'WIT', offset: '+09:00' };
  if (WITA.some((p) => r.includes(p))) return { label: 'WITA', offset: '+08:00' };
  return { label: 'WIB', offset: '+07:00' };
}

/** "KAB. ASAHAN" -> "Kab. Asahan" */
export function cityLabel(name: string) {
  return name.toLowerCase().replace(/(^|[\s.(-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

/**
 * Jadwal sholat resmi Kemenag per kabupaten/kota dari api.myquran.com. Daftar wilayah disimpan di memori,
 * jadwal disimpan per bulan di database.
 */
@Injectable()
export class PrayerScheduleService {
  private readonly logger = new Logger(PrayerScheduleService.name);
  private readonly base: string;
  private cities: PrayerCity[] | null = null;

  constructor(
    private prisma: PrismaService,
    config: ConfigService,
  ) {
    this.base = (config.get<string>('PRAYER_API_BASE') || 'https://api.myquran.com/v2').replace(/\/$/, '');
  }

  private async fetchData(path: string) {
    const res = await fetch(`${this.base}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = (await res.json().catch(() => null)) as { status?: boolean; data?: any } | null;
    if (!res.ok || !body?.status || !body.data) throw new Error(`HTTP ${res.status}`);
    return body.data;
  }

  async listCities(): Promise<PrayerCity[]> {
    if (!this.cities) {
      try {
        const data = (await this.fetchData('/sholat/kota/semua')) as { id: string; lokasi: string }[];
        this.cities = data
          .map((c) => ({ id: String(c.id), name: String(c.lokasi) }))
          .sort((a, b) => a.name.replace(/^(KAB\.|KOTA) /, '').localeCompare(b.name.replace(/^(KAB\.|KOTA) /, '')));
      } catch (e) {
        this.logger.warn(`Daftar wilayah sholat gagal diambil: ${(e as Error).message}`);
        throw new ServiceUnavailableException('Daftar wilayah jadwal sholat belum bisa dimuat. Coba lagi nanti.');
      }
    }
    return this.cities;
  }

  /** Untuk simpan cabang: id harus ada di daftar Kemenag. */
  async resolveCity(id: string): Promise<PrayerCity> {
    const city = (await this.listCities()).find((c) => c.id === id);
    if (!city) throw new BadRequestException('Wilayah jadwal sholat tidak ditemukan');
    return city;
  }

  private async month(cityId: string, year: number, month: number) {
    const key = { cityId, year, month };
    const saved = await this.prisma.prayerMonth.findUnique({ where: { cityId_year_month: key } });
    if (saved) return { region: saved.region, days: saved.days as Day[] };
    const data = await this.fetchData(`/sholat/jadwal/${cityId}/${year}/${String(month).padStart(2, '0')}`);
    const days: Day[] = (data.jadwal as any[]).map((d) => ({ date: String(d.date), ...Object.fromEntries(KEYS.map((k) => [k, String(d[k])])) }) as Day);
    const region = String(data.daerah ?? '');
    await this.prisma.prayerMonth.upsert({ where: { cityId_year_month: key }, create: { ...key, region, days }, update: { region, days } });
    return { region, days };
  }

  /** Jadwal dari titik cabang, tanpa internet; null bila titiknya belum diatur (0,0 jatuh di Teluk Guinea). */
  computed({ latitude, longitude }: { latitude: number; longitude: number }, ymds: string[]) {
    if (!latitude && !longitude) return null;
    const zone = indonesianZone(longitude);
    const hhmm = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: zone.tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    return {
      zone: zone.label,
      days: ymds.map((date) => ({
        date,
        times: Object.entries(kemenagTimes(latitude, longitude, date)).map(([key, at]) => ({ key, at: at.toISOString(), time: hhmm(at) })),
      })),
    };
  }

  /** Jadwal cabang untuk hitungan: resmi bila bisa, kalau tidak dari titik cabang, kalau tidak null. */
  async forOutlet(outlet: { prayerCityId: string | null; latitude: number; longitude: number }, ymds: string[]) {
    if (outlet.prayerCityId) {
      try {
        return (await this.days(outlet.prayerCityId, ymds)).days;
      } catch {
        // sudah dicatat di days(); lanjut dari titik cabang
      }
    }
    return this.computed(outlet, ymds)?.days ?? null;
  }

  /** Jadwal tanggal-tanggal ymd (boleh beda bulan) dalam bentuk yang sama dengan hitungan koordinat. */
  async days(cityId: string, ymds: string[]) {
    let zone = zoneOfRegion('');
    const out: { date: string; times: { key: string; at: string; time: string }[] }[] = [];
    const months = new Map<string, Awaited<ReturnType<PrayerScheduleService['month']>>>();
    try {
      for (const ymd of ymds) {
        const [y, m] = ymd.split('-').map(Number);
        const ym = `${y}-${m}`;
        if (!months.has(ym)) months.set(ym, await this.month(cityId, y, m));
        const { region, days } = months.get(ym)!;
        zone = zoneOfRegion(region);
        const day = days.find((d) => d.date === ymd);
        if (!day) throw new Error(`tanggal ${ymd} tidak ada`);
        out.push({
          date: ymd,
          times: KEYS.map((key) => ({ key, at: new Date(`${ymd}T${day[key]}:00${zone.offset}`).toISOString(), time: day[key] })),
        });
      }
    } catch (e) {
      this.logger.warn(`Jadwal sholat ${cityId} gagal diambil: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Jadwal sholat belum bisa dimuat. Coba lagi nanti.');
    }
    return { zone: zone.label, days: out };
  }
}
