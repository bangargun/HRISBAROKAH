import { Module } from '@nestjs/common';
import { LegalDocsModule } from '../legal-docs/legal-docs.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { TransfersController } from './transfers.controller';
import { TransfersService } from './transfers.service';

@Module({ imports: [LegalDocsModule, SchedulesModule], controllers: [TransfersController], providers: [TransfersService] })
export class TransfersModule {}
