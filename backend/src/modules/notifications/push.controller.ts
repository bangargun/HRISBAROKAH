import { Body, Controller, Delete, Get, Post, UseGuards } from '@nestjs/common';
import { IsString, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PushService } from './push.service';

// Hanya layanan pemberitahuan milik browser: server mengirim permintaan ke alamat ini
const PUSH_HOSTS = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\/\S+$/;

export class PushEndpointDto {
  @IsString()
  @MaxLength(1000)
  @Matches(PUSH_HOSTS, { message: 'Browser ini belum didukung untuk pemberitahuan' })
  endpoint: string;
}

export class PushSubscriptionDto extends PushEndpointDto {
  @Matches(/^[\w-]{87}=?$/, { message: 'Kunci browser tidak valid' })
  p256dh: string;

  @Matches(/^[\w-]{22}(==)?$/, { message: 'Kunci browser tidak valid' })
  auth: string;
}

/** Pemberitahuan browser untuk akun yang login. */
@UseGuards(JwtAuthGuard)
@Controller('me/push')
export class MyPushController {
  constructor(private push: PushService) {}

  @Get()
  key() {
    return this.push.publicKey();
  }

  @Post()
  subscribe(@CurrentUser('id') userId: string, @Body() dto: PushSubscriptionDto) {
    return this.push.subscribe(userId, dto);
  }

  @Delete()
  unsubscribe(@CurrentUser('id') userId: string, @Body() dto: PushEndpointDto) {
    return this.push.unsubscribe(userId, dto.endpoint);
  }
}
