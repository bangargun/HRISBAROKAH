import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SanctionsService } from './sanctions.service';
import { CreateSanctionDto } from './sanctions.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('sanctions')
export class SanctionsController {
  constructor(private service: SanctionsService) {}

  /** Sanksi milik sendiri: semua peran yang login (kru di aplikasi HP). */
  @Get('my')
  mine(@CurrentUser('id') userId: string) {
    return this.service.mine(userId);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
  @Get()
  list(@CurrentUser() user, @Query('outletId') outletId?: string, @Query('employeeId') employeeId?: string) {
    return this.service.list(user, outletId, employeeId);
  }

  /** Telat berat 60 hari terakhir yang belum punya surat pada tanggal itu (draf teguran untuk HR). */
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Get('needs-warning')
  needsWarning(@CurrentUser() user) {
    return this.service.needsWarning(user);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post()
  create(@CurrentUser() user, @Body() dto: CreateSanctionDto) {
    return this.service.create(user, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
