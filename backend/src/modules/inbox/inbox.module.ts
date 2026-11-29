import { Module } from '@nestjs/common';
import { AnnouncementsController, InboxController } from './inbox.controller';
import { InboxService } from './inbox.service';

@Module({ controllers: [InboxController, AnnouncementsController], providers: [InboxService] })
export class InboxModule {}
