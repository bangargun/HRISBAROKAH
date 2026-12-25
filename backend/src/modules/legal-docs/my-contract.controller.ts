import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AnswerContractDto, SignContractDto } from './legal-docs.dto';
import { CompanyRulesService } from './company-rules.service';
import { MyContractService } from './my-contract.service';

/** Kontrak kerja akun yang login (aplikasi HP kru): hanya miliknya sendiri. */
@UseGuards(JwtAuthGuard)
@Controller('me/contract')
export class MyContractController {
  constructor(private service: MyContractService) {}

  @Get()
  mine(@CurrentUser('id') userId: string) {
    return this.service.mine(userId);
  }

  @Post(':id/answer')
  answer(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnswerContractDto) {
    return this.service.answer(userId, id, dto);
  }

  @Post(':id/sign')
  sign(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SignContractDto) {
    return this.service.sign(userId, id, dto);
  }

  @Post('files/:fileId/link')
  link(@CurrentUser('id') userId: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    return this.service.fileLink(userId, fileId);
  }
}

/** Peraturan perusahaan yang berlaku di cabang akun yang login (aplikasi HP kru). */
@UseGuards(JwtAuthGuard)
@Controller('me/company-rules')
export class MyCompanyRulesController {
  constructor(private service: CompanyRulesService) {}

  @Get()
  mine(@CurrentUser('id') userId: string) {
    return this.service.mine(userId);
  }
}

/** Kontrak bertanda tangan lewat tautan singkat (tanpa login): dibuka di browser dari aplikasi kru. */
@Controller('contract-files')
export class ContractFileController {
  constructor(private service: MyContractService) {}

  @Get(':id')
  async file(@Param('id', ParseUUIDPipe) id: string, @Query('e') e: string, @Query('s') s: string, @Res() res: Response) {
    const { file, data } = await this.service.signedFile(id, e, s);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(data);
  }
}
