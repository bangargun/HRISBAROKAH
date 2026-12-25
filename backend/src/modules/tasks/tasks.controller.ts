import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { RateTaskDto, RetakeTaskDto, SaveTaskPlanDto, SaveTaskTypeDto, SubmitTaskDto, TaskQueryDto } from './tasks.dto';
import { TasksService } from './tasks.service';

/** Tugas berfoto untuk akun yang login di aplikasi HP: hanya tugas miliknya sendiri. */
@UseGuards(JwtAuthGuard)
@Controller('my-tasks')
export class MyTasksController {
  constructor(private service: TasksService) {}

  @Get()
  mine(@CurrentUser('id') userId: string) {
    return this.service.mine(userId);
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: SubmitTaskDto) {
    return this.service.submit(userId, id, dto);
  }
}

/** Asisten SPV Pelayanan hanya melihat. */
const VIEWERS = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE];

/** Memberi dan menilai tugas. Siapa mengurus tugas siapa dicek di TasksService. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
@Controller('tasks')
export class TasksController {
  constructor(private service: TasksService) {}

  @Roles(...VIEWERS)
  @Get('board')
  board(@CurrentUser() user: AuthUser, @Query() q: TaskQueryDto) {
    return this.service.board(user, q);
  }

  @Roles(...VIEWERS)
  @Get('load')
  load(@CurrentUser() user: AuthUser, @Query() q: TaskQueryDto) {
    return this.service.load(user, q);
  }

  @Roles(...VIEWERS)
  @Get('overdue')
  overdue(@CurrentUser() user: AuthUser) {
    return this.service.overdue(user);
  }

  @Roles(...VIEWERS)
  @Get('types')
  types(@Query() q: TaskQueryDto) {
    return this.service.types(q.audience, q.all === '1');
  }

  @Post('types')
  createType(@CurrentUser() user: AuthUser, @Body() dto: SaveTaskTypeDto) {
    return this.service.saveType(user, dto);
  }

  @Put('types/:id')
  updateType(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SaveTaskTypeDto) {
    return this.service.saveType(user, dto, id);
  }

  @Roles(...VIEWERS)
  @Get('plans')
  plans(@CurrentUser() user: AuthUser, @Query() q: TaskQueryDto) {
    return this.service.plans(user, q);
  }

  @Post('plans')
  createPlan(@CurrentUser() user: AuthUser, @Body() dto: SaveTaskPlanDto) {
    return this.service.createPlan(user, dto);
  }

  @Delete('plans/:id')
  stopPlan(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.stopPlan(user, id);
  }

  @Post(':id/rate')
  @HttpCode(200)
  rate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RateTaskDto) {
    return this.service.rate(user, id, dto);
  }

  @Post(':id/retake')
  @HttpCode(200)
  retake(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RetakeTaskDto) {
    return this.service.retake(user, id, dto);
  }

  @Delete(':id')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.cancel(user, id);
  }
}
