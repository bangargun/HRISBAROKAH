import { Module } from '@nestjs/common';
import { BreakRosterController } from './break-roster.controller';
import { BreakRosterService } from './break-roster.service';

@Module({
  controllers: [BreakRosterController],
  providers: [BreakRosterService],
  exports: [BreakRosterService],
})
export class BreaksModule {}
