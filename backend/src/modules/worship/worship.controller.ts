import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post, Put, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { createReadStream, existsSync } from 'fs';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/utils/outlet-scope.util';
import { audioMime } from '../../common/utils/attendance-photo.util';
import { ExcuseDto, JuzRecordingDto, JuzReviewDto, JuzTargetDto, WorshipQueryDto } from './worship.dto';
import { WorshipService } from './worship.service';

/** Al-Qur'an dan shalat milik akun yang login (aplikasi kru). */
@UseGuards(JwtAuthGuard)
@Controller('my-worship')
export class MyWorshipController {
  constructor(private service: WorshipService) {}

  @Get()
  mine(@CurrentUser('id') userId: string) {
    return this.service.mine(userId);
  }

  @Get('pages/:page')
  page(@CurrentUser('id') userId: string, @Param('page', ParseIntPipe) page: number) {
    return this.service.page(userId, page);
  }

  @Post('pages/:page/finish')
  @HttpCode(200)
  finish(@CurrentUser('id') userId: string, @Param('page', ParseIntPipe) page: number) {
    return this.service.finishPage(userId, page);
  }

  @Post('juz/:id/recording')
  @HttpCode(200)
  record(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: JuzRecordingDto) {
    return this.service.record(userId, id, dto.audioBase64);
  }

  @Post('prayer')
  @HttpCode(200)
  prayer(@CurrentUser('id') userId: string) {
    return this.service.tapMine(userId);
  }

  @Post('excuse')
  @HttpCode(200)
  excuse(@CurrentUser('id') userId: string, @Body() dto: ExcuseDto) {
    return this.service.setExcuse(userId, dto.on);
  }
}

/** Asisten SPV Pelayanan hanya melihat. */
const VIEWERS = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER, UserRole.ASST_SPV_SERVICE];

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
@Controller('worship')
export class WorshipController {
  constructor(private service: WorshipService) {}

  @Roles(...VIEWERS)
  @Get()
  overview(@CurrentUser() user: AuthUser, @Query() q: WorshipQueryDto) {
    return this.service.overview(user, q.outletId);
  }

  @Roles(...VIEWERS)
  @Get('recordings/:id/audio')
  async audio(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const { file } = await this.service.audio(user, id);
    if (!existsSync(file)) throw new NotFoundException('Berkas rekaman tidak ditemukan');
    return new StreamableFile(createReadStream(file), { type: audioMime(file) });
  }

  @Post('recordings/:id/review')
  @HttpCode(200)
  review(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: JuzReviewDto) {
    return this.service.review(user, id, dto.ok);
  }

  @Put('targets/:employeeId')
  target(@CurrentUser() user: AuthUser, @Param('employeeId') employeeId: string, @Body() dto: JuzTargetDto) {
    return this.service.setTarget(user, employeeId, dto.targetJuz);
  }
}
