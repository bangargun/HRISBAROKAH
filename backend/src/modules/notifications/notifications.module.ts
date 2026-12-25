import { Global, Module } from '@nestjs/common';
import { TelegramClient } from './telegram.client';
import { NotificationsService } from './notifications.service';
import { DigestService } from './digest.service';
import { MyPushController } from './push.controller';
import { PushService } from './push.service';
import { MyTelegramController, NotificationsAdminController, TelegramWebhookController } from './telegram.controller';

/** Global: modul pengajuan, rekening, koreksi dan tablet memanggil NotificationsService. */
@Global()
@Module({
  controllers: [TelegramWebhookController, MyTelegramController, MyPushController, NotificationsAdminController],
  providers: [TelegramClient, NotificationsService, DigestService, PushService],
  exports: [NotificationsService, PushService, TelegramClient],
})
export class NotificationsModule {}
