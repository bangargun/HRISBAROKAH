import { Module } from '@nestjs/common';
import { BreakRosterController } from './break-roster.controller';
import { BreakRosterService } from './break-roster.service';
import { BreakSwapController } from './break-swap.controller';
import { BreakSwapService } from './break-swap.service';
import { BreakRecapController } from './break-recap.controller';
import { BreakRecapService } from './break-recap.service';
import { BreakSkipService } from './break-skip.service';
import { PayrollModule } from '../payroll/payroll.module';

@Module({
  imports: [PayrollModule],
  controllers: [BreakRosterController, BreakSwapController, BreakRecapController],
  providers: [BreakRosterService, BreakSwapService, BreakRecapService, BreakSkipService],
  exports: [BreakRosterService, BreakSwapService, BreakRecapService, BreakSkipService],
})
export class BreaksModule {}
