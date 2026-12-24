import { Module } from '@nestjs/common';
import { ReligionModule } from '../religion/religion.module';
import { MyWorshipController, WorshipController } from './worship.controller';
import { WorshipService } from './worship.service';

@Module({ imports: [ReligionModule], controllers: [MyWorshipController, WorshipController], providers: [WorshipService], exports: [WorshipService] })
export class WorshipModule {}
