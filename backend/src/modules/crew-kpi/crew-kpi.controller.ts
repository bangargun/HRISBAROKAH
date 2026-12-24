import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { SaveCrewKpiSettingsDto } from './crew-kpi.dto';
import { CrewKpiService } from './crew-kpi.service';

/** Bobot KPI kru, masa percobaan, dan batas-batasnya. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
@Controller('crew-kpi-settings')
export class CrewKpiController {
  constructor(private service: CrewKpiService) {}

  @Get()
  get() {
    return this.service.settings();
  }

  @Put()
  save(@CurrentUser() user: AuthUser, @Body() dto: SaveCrewKpiSettingsDto) {
    return this.service.save(user, dto);
  }
}
