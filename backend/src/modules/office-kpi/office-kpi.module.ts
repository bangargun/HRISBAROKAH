import { Module } from '@nestjs/common';
import { MrisModule } from '../outlet-sales/mris.module';
import { WorshipModule } from '../worship/worship.module';
import { MyOfficeKpiController, OfficeKpiController } from './office-kpi.controller';
import { OfficeKpiService } from './office-kpi.service';
import { OfficeVisitsService } from './office-visits.service';

@Module({ imports: [MrisModule, WorshipModule], controllers: [OfficeKpiController, MyOfficeKpiController], providers: [OfficeKpiService, OfficeVisitsService] })
export class OfficeKpiModule {}
