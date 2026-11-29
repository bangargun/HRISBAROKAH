import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MAX_SOP_BYTES, SopService, UploadedSopFile } from './sop.service';
import { SetSopActiveDto, UploadSopDto } from './sop.dto';

/** PDF SOP lewat tautan bertanda tangan (tanpa login): dibuka di browser dari aplikasi kru. */
@Controller('sop')
export class SopFileController {
  constructor(private service: SopService) {}

  @Get(':id/file')
  async file(@Param('id', ParseUUIDPipe) id: string, @Query('exp') exp: string, @Query('sig') sig: string, @Res() res: Response) {
    const { doc, data } = await this.service.signedFile(id, exp, sig);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(doc.fileName ?? `${doc.title}.pdf`)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(data);
  }
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('sop')
export class SopController {
  constructor(private service: SopService) {}

  /** SOP aktif untuk semua pengguna yang login (kru: kartu SOP di aplikasi HP). */
  @Get('my')
  mine(@CurrentUser('id') userId: string) {
    return this.service.myList(userId);
  }

  @Post(':id/read')
  read(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markRead(userId, id);
  }

  @Post(':id/link')
  link(@CurrentUser('role') role: UserRole, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.fileLink(role, id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Get()
  adminList() {
    return this.service.adminList();
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Get(':id/readers')
  readers(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.readers(id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post()
  // Sedikit di atas 10 MB agar pesan "maksimal 10 MB" dari service yang tampil
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SOP_BYTES + 1, files: 1 } }))
  upload(@Body() dto: UploadSopDto, @UploadedFile() file?: UploadedSopFile) {
    return this.service.upload(dto.title, dto.category, file);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Patch(':id')
  setActive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetSopActiveDto) {
    return this.service.setActive(id, dto.isActive);
  }
}
