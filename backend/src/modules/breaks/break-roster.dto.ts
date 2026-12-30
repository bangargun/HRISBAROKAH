import { Transform, Type } from 'class-transformer';
import { BreakSessionDto } from '../outlets/outlets.dto';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, ValidateIf, ValidateNested, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HH_MM_MESSAGE = 'Format jam harus HH:mm, misalnya 14:00';
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const YMD_MESSAGE = 'Tanggal harus berformat YYYY-MM-DD';

export class RosterDateDto {
  @Matches(YMD, { message: YMD_MESSAGE })
  date: string;
}

export class MoveRosterDto extends RosterDateDto {
  @IsUUID('4', { message: 'Kru tidak valid' })
  employeeId: string;

  @Matches(HH_MM, { message: HH_MM_MESSAGE })
  start: string;
}

/** Jam istirahat satu kru untuk satu hari, diatur manual (Kepala Cabang / tablet). */
export class SetBreakTimeDto extends MoveRosterDto {
  @Matches(HH_MM, { message: HH_MM_MESSAGE })
  end: string;
}

/** Isian istirahat dari form cabang yang belum disimpan. */
export class SimulateRosterDto extends RosterDateDto {
  @Matches(HH_MM, { message: HH_MM_MESSAGE })
  breakWindowStart: string;

  @Matches(HH_MM, { message: HH_MM_MESSAGE })
  breakWindowEnd: string;

  @Transform(({ value }) => (typeof value === 'string' ? Number(value) : value))
  @IsInt()
  @Min(1, { message: 'Durasi istirahat minimal 1 menit' })
  @Max(240, { message: 'Durasi istirahat maksimal 240 menit' })
  @IsOptional()
  breakLimitMins?: number;

  // Sesi manual dari form; null = form memakai giliran dari jendela + durasi
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => BreakSessionDto)
  @IsOptional()
  breakSessions?: BreakSessionDto[] | null;
}

export class SwapRequestDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal harus berformat YYYY-MM-DD' })
  date: string;

  @IsUUID('4', { message: 'Rekan tidak valid' })
  targetEmployeeId: string;
}

export class SwapResponseDto {
  @IsBoolean()
  accept: boolean;
}

export class BreakRecapQueryDto {
  @IsUUID('4', { message: 'Cabang tidak valid' })
  outletId: string;

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(2020)
  @Max(2100)
  year: number;

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(12)
  month: number;

  /** Hanya untuk PDF: satu karyawan; kosong = semua */
  @IsOptional()
  @IsUUID('4', { message: 'Karyawan tidak valid' })
  employeeId?: string;
}

export class BreakEditDto {
  @Matches(HH_MM, { message: HH_MM_MESSAGE })
  start: string;

  // Kosong = belum selesai (dianggap masih istirahat)
  @IsOptional()
  @Matches(HH_MM, { message: HH_MM_MESSAGE })
  end?: string | null;

  @IsString()
  @MinLength(3, { message: 'Isi catatan perubahan (minimal 3 huruf)' })
  @MaxLength(300)
  note: string;
}

export class BreakCreateDto extends BreakEditDto {
  @IsUUID('4', { message: 'Absen tidak valid' })
  attendanceId: string;
}
