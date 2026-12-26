import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

export interface MrisDay {
  outlet: string;
  /** Tanggal shift MRIS (02.00 s.d. 02.00) */
  date: string;
  total: number;
  count: number;
  /** Penjualan hari itu sampai jam yang sama dengan sekarang */
  untilNow: number;
  /** 24 angka mulai pukul 02.00 */
  hours?: number[];
}
export interface MrisSales { today: string; asOf: string; outlets: string[]; days: MrisDay[] }
export interface MrisPrices {
  outlets: string[];
  items: {
    name: string;
    unit: string;
    count: number;
    outlets: { outlet: string; price: number; qty: number; count: number }[];
    weeks: { start: string; avg: number | null; low: number | null; high: number | null }[];
  }[];
}
export interface MrisFloor {
  outlets: {
    outlet: string;
    tables: { id: string; label: string; seats: number }[];
    /** Belum dibayar; `table` null = bawa pulang */
    orders: { id: string; table: string | null; since: string; amount: number; portions: number }[];
    /** Terbaru dulu */
    payments: { id: string; table: string | null; amount: number }[];
    sales: number;
  }[];
}

export interface MrisReports {
  /** Tanggal yang ada penjualan atau laporannya; `at` null = laporan lama tanpa jam diterima */
  days: { outlet: string; date: string; closing: { at: string | null } | null; opname: { at: string | null } | null }[];
  outlets: string[];
}

const CACHE_MS = 20_000;
/** Ruang makan ditampilkan live, jadi simpanannya lebih singkat dari jeda muat ulang layar (10 detik). */
const FLOOR_CACHE_MS = 5_000;
const TIMEOUT_MS = 20_000;

/** Pembaca data penjualan MRIS (hanya baca). Kuncinya tinggal di server, tidak pernah dikirim ke browser. */
@Injectable()
export class MrisClient {
  private readonly log = new Logger(MrisClient.name);
  // Beberapa layar yang meminta angka sama berbagi satu permintaan ke MRIS
  private readonly cache = new Map<string, { at: number; data: Promise<unknown> }>();

  sales(from: string, to: string, hours = false) {
    return this.get<MrisSales>(`sales?from=${from}&to=${to}${hours ? '&hours=1' : ''}`);
  }

  prices(from: string, to: string) {
    return this.get<MrisPrices>(`prices?from=${from}&to=${to}`);
  }

  reports(from: string, to: string) {
    return this.get<MrisReports>(`reports?from=${from}&to=${to}`);
  }

  floor() {
    return this.get<MrisFloor>('floor', FLOOR_CACHE_MS);
  }

  private get<T>(path: string, ttl = CACHE_MS): Promise<T> {
    const hit = this.cache.get(path);
    if (hit && Date.now() - hit.at < ttl) return hit.data as Promise<T>;
    const data = this.fetch<T>(path);
    this.cache.delete(path);
    this.cache.set(path, { at: Date.now(), data });
    data.catch(() => this.cache.delete(path));
    if (this.cache.size > 50) this.cache.delete(this.cache.keys().next().value!);
    return data;
  }

  private async fetch<T>(path: string): Promise<T> {
    const base = process.env.MRIS_API_URL;
    const key = process.env.MRIS_READ_TOKEN;
    if (!base || !key) throw new ServiceUnavailableException('Sambungan ke MRIS belum diatur di server');
    try {
      const res = await fetch(`${base}/api/hris/${path}`, { headers: { 'x-hris-token': key }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`kode ${res.status}`);
      return (await res.json()) as T;
    } catch (e) {
      this.log.warn(`MRIS ${path.split('?')[0]}: ${(e as Error).message}`);
      throw new ServiceUnavailableException('MRIS sedang tidak bisa dihubungi');
    }
  }
}
