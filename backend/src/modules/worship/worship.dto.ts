import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class JuzRecordingDto {
  // 2 MB dalam base64
  @IsString() @IsNotEmpty({ message: 'Rekaman kosong' }) @MaxLength(2_800_000, { message: 'Rekaman terlalu panjang' })
  audioBase64: string;
}

export class ExcuseDto {
  @IsBoolean() on: boolean;
}

export class WorshipQueryDto {
  @IsOptional() @IsUUID('4', { message: 'Cabang tidak valid' })
  outletId?: string;
}

export class JuzReviewDto {
  @IsBoolean() ok: boolean;
}

export class JuzTargetDto {
  @IsInt() @Min(1, { message: 'Target minimal 1 juz' }) @Max(30, { message: 'Target paling banyak 30 juz' })
  targetJuz: number;
}
