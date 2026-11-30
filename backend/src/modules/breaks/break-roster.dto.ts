import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';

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
}
