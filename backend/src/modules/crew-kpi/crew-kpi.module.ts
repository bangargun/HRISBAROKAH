import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module';
import { WorshipModule } from '../worship/worship.module';
import { CrewKpiController } from './crew-kpi.controller';
import { CrewKpiService } from './crew-kpi.service';

@Module({ imports: [TasksModule, WorshipModule], controllers: [CrewKpiController], providers: [CrewKpiService], exports: [CrewKpiService] })
export class CrewKpiModule {}
