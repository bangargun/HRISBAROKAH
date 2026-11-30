import { Module } from '@nestjs/common';
import { BreaksModule } from '../breaks/breaks.module';
import { OutletBotService } from './outlet-bot.service';
import { OutletReportService } from './outlet-report.service';

/** Menu bot Telegram per cabang: kehadiran dan jadwal istirahat (NotificationsModule global). */
@Module({
  imports: [BreaksModule],
  providers: [OutletBotService, OutletReportService],
})
export class BotModule {}
