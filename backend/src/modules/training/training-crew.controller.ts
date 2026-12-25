import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TrainingCrewService } from './crew.service';
import { BondsService } from './bonds.service';
import { ReasonDto, SignBondDto, SubmitAnswersDto } from './training.dto';

/** Pelatihan untuk akun yang login di aplikasi HP: hanya data miliknya sendiri. */
@UseGuards(JwtAuthGuard)
@Controller('training/my')
export class TrainingCrewController {
  constructor(
    private crew: TrainingCrewService,
    private bonds: BondsService,
  ) {}

  @Get('bonds')
  myBonds(@CurrentUser('id') userId: string) {
    return this.bonds.mine(userId);
  }

  @Post('bonds/:id/sign')
  signBond(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: SignBondDto) {
    return this.bonds.sign(userId, id, dto.signatureBase64);
  }

  @Post('bonds/:id/decline')
  declineBond(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: ReasonDto) {
    return this.bonds.decline(userId, id, dto.reason);
  }

  @Get('modules')
  modules(@CurrentUser('id') userId: string) {
    return this.crew.modules(userId);
  }

  @Get('modules/:id')
  module(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.crew.module(userId, id);
  }

  @Post('modules/:id/attempts')
  submitModule(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: SubmitAnswersDto) {
    return this.crew.submitModule(userId, id, dto);
  }

  @Get('quizzes')
  quizzes(@CurrentUser('id') userId: string) {
    return this.crew.quizzes(userId);
  }

  @Get('quizzes/:id')
  quiz(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.crew.quiz(userId, id);
  }

  @Post('quizzes/:id/attempts')
  submitQuiz(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: SubmitAnswersDto) {
    return this.crew.submitQuiz(userId, id, dto);
  }

  @Get('sessions')
  sessions(@CurrentUser('id') userId: string) {
    return this.crew.sessions(userId);
  }
}
