import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TransfersService } from './transfers.service';
import { CreateTransferDto } from './transfers.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('employee-transfers')
export class TransfersController {
  constructor(private service: TransfersService) {}

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER)
  @Get('employee/:employeeId')
  list(@CurrentUser() user, @Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return this.service.list(user, employeeId);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post('employee/:employeeId')
  create(@CurrentUser() user, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Body() dto: CreateTransferDto) {
    return this.service.create(user, employeeId, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post(':id/cancel')
  cancel(@CurrentUser() user, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(user, id);
  }
}
