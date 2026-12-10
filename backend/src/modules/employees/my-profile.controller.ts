import { Body, Controller, Delete, Get, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ProfileService } from './profile.service';
import { BankChangeDto, MyPhotoDto, UpdateMyProfileDto } from './profile.dto';
import { RegistrationsService } from './registrations.service';

/** Data diri akun yang login (aplikasi HP kru): hanya miliknya sendiri. */
@UseGuards(JwtAuthGuard)
@Controller('me/profile')
export class MyProfileController {
  constructor(
    private profile: ProfileService,
    private registrations: RegistrationsService,
  ) {}

  @Get()
  get(@CurrentUser('id') userId: string) {
    return this.profile.myProfile(userId);
  }

  @Put()
  update(@CurrentUser('id') userId: string, @Body() dto: UpdateMyProfileDto) {
    return this.profile.updateMyProfile(userId, dto);
  }

  /** Foto profil baru, hanya bila HR memintanya. */
  @Post('photo')
  submitPhoto(@CurrentUser('id') userId: string, @Body() dto: MyPhotoDto) {
    return this.registrations.submitMyPhoto(userId, dto.photoBase64);
  }

  @Post('bank-change')
  requestBankChange(@CurrentUser('id') userId: string, @Body() dto: BankChangeDto) {
    return this.profile.requestBankChange(userId, dto);
  }

  @Delete('bank-change')
  cancelBankChange(@CurrentUser('id') userId: string) {
    return this.profile.cancelBankChange(userId);
  }
}
