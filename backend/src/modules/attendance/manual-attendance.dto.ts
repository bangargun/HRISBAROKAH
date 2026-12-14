import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsUUID, Matches, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { ManualDayKind } from '@prisma/client';

export class ManualDayEntryDto {
  @IsUUID('4', { message: 'Karyawan tidak valid' })
  employeeId: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal harus YYYY-MM-DD' })
  date: string;

  /** null = kosongkan sel */
  @ValidateIf((o) => o.kind !== null)
  @IsEnum(ManualDayKind, { message: 'Isian harus HADIR, TELAT, ALPA atau OFF' })
  kind: ManualDayKind | null;

  @IsOptional()
  @IsInt()
  @Min(1, { message: 'Menit telat minimal 1' })
  @Max(1440)
  lateMinutes?: number;
}

export class SaveManualDaysDto {
  @IsUUID('4', { message: 'Cabang tidak valid' })
  outletId: string;

  @IsArray()
  @ArrayMaxSize(6000)
  @ValidateNested({ each: true })
  @Type(() => ManualDayEntryDto)
  entries: ManualDayEntryDto[];
}

export class SetAutoStartDto {
  /** null = semua dihitung otomatis */
  @ValidateIf((o) => o.date !== null)
  @IsDateString({ strict: true }, { message: 'Tanggal tidak valid' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal harus YYYY-MM-DD' })
  date: string | null;
}
