import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CompanyRulesService } from './company-rules.service';
import { LegalDocsService } from './legal-docs.service';
import { MAX_DOCUMENT_BYTES, UploadedDocumentFile } from '../employees/employee-documents.service';
import { CancelLegalDocDto, CreateLegalDocDto, PublishRulesDto, ReplyObjectionDto } from './legal-docs.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('legal-docs')
export class LegalDocsController {
  constructor(
    private service: LegalDocsService,
    private rules: CompanyRulesService,
  ) {}

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
  @Get()
  list(@CurrentUser() user, @Query('category') category?: string, @Query('outletId') outletId?: string) {
    return this.service.list(user, category, outletId);
  }

  /** Peraturan perusahaan per cabang (di atas ':id' supaya tidak terbaca sebagai id surat). */
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
  @Get('rules')
  listRules(@CurrentUser() user) {
    return this.rules.list(user);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.AREA_MANAGER, UserRole.STORE_MANAGER)
  @Get('rules/:outletId')
  oneRules(@CurrentUser() user, @Param('outletId', ParseUUIDPipe) outletId: string) {
    return this.rules.one(user, outletId);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post('rules/:outletId')
  publishRules(@CurrentUser() user, @Param('outletId', ParseUUIDPipe) outletId: string, @Body() dto: PublishRulesDto) {
    return this.rules.publish(user, outletId, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Get(':id')
  one(@Param('id') id: string) {
    return this.service.one(id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post(':id/send')
  send(@Param('id') id: string) {
    return this.service.send(id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post(':id/remind')
  remind(@Param('id') id: string) {
    return this.service.remind(id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post(':id/reply')
  reply(@Param('id') id: string, @Body() dto: ReplyObjectionDto) {
    return this.service.reply(id, dto);
  }

  /** Foto atau PDF semua halaman kontrak yang sudah ditandatangani di kertas. */
  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post(':id/signed')
  @UseInterceptors(FilesInterceptor('files', 10, { limits: { fileSize: MAX_DOCUMENT_BYTES + 1 } }))
  uploadSigned(@CurrentUser() user, @Param('id') id: string, @UploadedFiles() files: UploadedDocumentFile[] = []) {
    return this.service.uploadSigned(user, id, files);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post()
  create(@CurrentUser() user, @Body() dto: CreateLegalDocDto) {
    return this.service.create(user, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Put(':id')
  update(@Param('id') id: string, @Body() dto: CreateLegalDocDto) {
    return this.service.update(id, dto);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post(':id/apply')
  apply(@CurrentUser() user, @Param('id') id: string) {
    return this.service.apply(user, id);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
  @Post(':id/cancel')
  cancel(@CurrentUser() user, @Param('id') id: string, @Body() dto: CancelLegalDocDto) {
    return this.service.cancel(user, id, dto);
  }
}
