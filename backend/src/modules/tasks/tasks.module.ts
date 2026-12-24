import { Module } from '@nestjs/common';
import { MyTasksController, TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

@Module({ controllers: [MyTasksController, TasksController], providers: [TasksService], exports: [TasksService] })
export class TasksModule {}
