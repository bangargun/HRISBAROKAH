import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsUUID, Matches, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { ManualDayKind, ManualDayReason } from '@prisma/client';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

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

  /** Jam istirahat HH:mm; kosong/null = tanpa jam istirahat. Harus diisi berpasangan. */
  @IsOptional()
  @Matches(HHMM, { message: 'Jam mulai istirahat harus HH:mm' })
  breakStart?: string | null;

  @IsOptional()
  @Matches(HHMM, { message: 'Jam selesai istirahat harus HH:mm' })
  breakEnd?: string | null;

  /** Diperintah tidak istirahat: jam lembur tunai (di luar gaji); kosong/null = tidak ada */
  @IsOptional()
  @IsInt()
  @Min(1, { message: 'Jam lembur minimal 1' })
  @Max(12, { message: 'Jam lembur paling banyak 12' })
  skipBreakHours?: number | null;

  @IsOptional()
  @Matches(HHMM, { message: 'Jam masuk harus HH:mm' })
  clockIn?: string | null;

  @IsOptional()
  @Matches(HHMM, { message: 'Jam pulang harus HH:mm' })
  clockOut?: string | null;

  /** Kenapa diisi manual; wajib sejak tanggal mulai hitung otomatis */
  @IsOptional()
  @IsEnum(ManualDayReason, { message: 'Alasan isian manual tidak valid' })
  reason?: ManualDayReason | null;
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
