import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { parseDateParam } from '../../common/utils/business-date.util';
import { BreakSwapService } from './break-swap.service';
import { SwapRequestDto, SwapResponseDto } from './break-roster.dto';

/** Tukar giliran istirahat antar kru (aplikasi HP): untuk kru yang login. */
@UseGuards(JwtAuthGuard)
@Controller('break-swaps')
export class BreakSwapController {
  constructor(private swaps: BreakSwapService) {}

  @Get()
  options(@CurrentUser('id') userId: string) {
    return this.swaps.options(userId);
  }

  @Post()
  request(@CurrentUser('id') userId: string, @Body() dto: SwapRequestDto) {
    return this.swaps.request(userId, parseDateParam(dto.date), dto.targetEmployeeId);
  }

  @Post(':id/respond')
  respond(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SwapResponseDto) {
    return this.swaps.respond(userId, id, dto.accept);
  }

  @Post(':id/cancel')
  cancel(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.swaps.cancel(userId, id);
  }
}
