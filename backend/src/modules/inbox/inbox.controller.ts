import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { InboxService } from './inbox.service';
import { SaveAnnouncementDto } from './inbox.dto';

/** Kotak masuk milik pengguna yang login (aplikasi kru). */
@UseGuards(JwtAuthGuard)
@Controller('inbox')
export class InboxController {
  constructor(private service: InboxService) {}

  @Get('my')
  list(@CurrentUser('id') userId: string) {
    return this.service.myList(userId);
  }

  @Get('my/summary')
  summary(@CurrentUser('id') userId: string) {
    return this.service.mySummary(userId);
  }

  @Post(':id/read')
  read(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markRead(userId, id);
  }
}

/** Pengumuman untuk kru (kotak masuk + teks berjalan): HR dan Super Admin. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
@Controller('announcements')
export class AnnouncementsController {
  constructor(private service: InboxService) {}

  @Get()
  list() {
    return this.service.announcements();
  }

  @Post()
  create(@CurrentUser('id') userId: string, @Body() dto: SaveAnnouncementDto) {
    return this.service.createAnnouncement(userId, dto);
  }

  @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveAnnouncementDto) {
    return this.service.updateAnnouncement(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.removeAnnouncement(id);
  }
}
