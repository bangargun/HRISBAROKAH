import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { RegistrationStatus, UserRole } from '@prisma/client';
import { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RegistrationsService } from './registrations.service';
import { AcceptRegistrationDto, SubmitRegistrationDto } from './registrations.dto';
import { RejectBankChangeDto } from './profile.dto';

function sendImage(res: Response, img: { data: Buffer; mime: string }) {
  res.setHeader('Content-Type', img.mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(img.data);
}

/** Halaman formulir publik (tanpa login): dijaga kode link yang bisa diganti HR. */
@Controller('registration')
export class PublicRegistrationController {
  constructor(private service: RegistrationsService) {}

  @Get('form')
  form(@Query('k') code?: string) {
    return this.service.form(code);
  }

  @Post()
  @HttpCode(200)
  submit(@Body() dto: SubmitRegistrationDto, @Ip() ip: string) {
    // `trust proxy` (main.ts) membuat req.ip jadi alamat klien asli di belakang Nginx
    return this.service.submit(dto, ip);
  }
}

/** Antrean Formulir Masuk: hanya HR dan Super Admin. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
@Controller('registrations')
export class RegistrationsController {
  constructor(private service: RegistrationsService) {}

  @Get('link')
  link() {
    return this.service.link();
  }

  @Post('link/rotate')
  rotate() {
    return this.service.rotateLink();
  }

  @Get('pending-count')
  pendingCount() {
    return this.service.pendingCount();
  }

  @Get()
  list(@Query('status') status?: string) {
    return this.service.list(status === RegistrationStatus.PENDING ? RegistrationStatus.PENDING : undefined);
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(id);
  }

  @Get(':id/selfie')
  async selfie(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    sendImage(res, await this.service.selfie(id));
  }

  @Post(':id/accept')
  accept(@CurrentUser() user, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AcceptRegistrationDto) {
    return this.service.accept(user, id, dto);
  }

  @Post(':id/reject')
  reject(@CurrentUser() user, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectBankChangeDto) {
    return this.service.reject(user, id, dto.note);
  }
}

/** Foto profil karyawan: data pribadi, hanya HR dan Super Admin. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.HR_ADMIN)
@Controller('employees')
export class EmployeePhotoController {
  constructor(private service: RegistrationsService) {}

  @Get(':id/photo')
  async photo(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    sendImage(res, await this.service.employeePhoto(id));
  }
}
