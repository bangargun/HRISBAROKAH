import { Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { PrismaService } from '../../prisma/prisma.service';
import { TelegramClient } from './telegram.client';

const KEYS = 'web-push-keys';

export interface PushMessage { title: string; body: string; tag: string }

/** Pemberitahuan browser (Web Push) untuk web admin; berbunyi di HP walau aplikasinya tertutup. */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private keys?: Promise<webpush.VapidKeys>;

  constructor(
    private prisma: PrismaService,
    private telegram: TelegramClient,
  ) {}

  /** Kunci server dibuat sekali lalu disimpan; menggantinya memutus semua HP yang sudah aktif. */
  private vapid() {
    this.keys ??= (async () => {
      await this.prisma.appState.createMany({ data: [{ key: KEYS, value: JSON.stringify(webpush.generateVAPIDKeys()) }], skipDuplicates: true });
      return JSON.parse((await this.prisma.appState.findUniqueOrThrow({ where: { key: KEYS } })).value) as webpush.VapidKeys;
    })().catch((err) => {
      this.keys = undefined;
      throw err;
    });
    return this.keys;
  }

  async publicKey() {
    return { publicKey: (await this.vapid()).publicKey };
  }

  /** Browser yang dipakai bergantian: pemberitahuannya ikut akun yang terakhir mengaktifkan. */
  async subscribe(userId: string, { endpoint, p256dh, auth }: { endpoint: string; p256dh: string; auth: string }) {
    const data = { userId, p256dh, auth };
    await this.prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
    return { ok: true };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
    return { ok: true };
  }

  /** Kirim ke semua browser akun ini. Tidak pernah melempar. */
  async send(userId: string, message: PushMessage) {
    try {
      const subs = await this.prisma.pushSubscription.findMany({ where: { userId, user: { isActive: true } } });
      if (!subs.length) return;
      const vapidDetails = { subject: this.telegram.publicUrl || 'https://localhost', ...(await this.vapid()) };
      await Promise.all(
        subs.map(({ endpoint, p256dh, auth }) =>
          // Setelah 10 menit pesannya sudah basi: tidak dikirim lagi ke HP yang baru menyala
          webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), { vapidDetails, TTL: 600, urgency: 'high', timeout: 10_000 }).catch(async (err) => {
            if (err.statusCode === 404 || err.statusCode === 410) await this.prisma.pushSubscription.deleteMany({ where: { endpoint } });
            else this.logger.warn(`Pemberitahuan HP gagal: ${err.statusCode ?? err.message}`);
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`Pemberitahuan HP gagal: ${(err as Error).message}`);
    }
  }
}
