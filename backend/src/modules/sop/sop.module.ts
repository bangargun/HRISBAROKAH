import { Module } from '@nestjs/common';
import { SopController, SopFileController } from './sop.controller';
import { SopService } from './sop.service';

@Module({
  controllers: [SopFileController, SopController],
  providers: [SopService],
})
export class SopModule {}
