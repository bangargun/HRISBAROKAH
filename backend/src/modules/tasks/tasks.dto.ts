import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const AUDIENCES = ['CREW', 'HEAD'] as const;
export type Audience = (typeof AUDIENCES)[number];
const DUES = ['TIME', 'OPEN', 'CLOSE', 'REPORT'];
const MAX_PHOTO = 2_800_000;

export class TaskQueryDto {
  @IsIn(AUDIENCES, { message: 'Jenis tugas tidak dikenal' })
  audience: Audience;

  @IsOptional() @IsUUID('4', { message: 'Cabang tidak valid' })
  outletId?: string;

  @IsOptional() @Matches(YMD, { message: 'Tanggal harus berformat YYYY-MM-DD' })
  date?: string;

  /** Jenis tugas: sertakan yang dinonaktifkan */
  @IsOptional() @IsIn(['1'])
  all?: string;
}

export class SaveTaskTypeDto {
  @IsIn(AUDIENCES) audience: Audience;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Nama tugas wajib diisi' }) @MaxLength(100)
  name: string;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Petunjuk foto wajib diisi' }) @MaxLength(1000)
  photoGuide: string;

  @Transform(trim) @IsString() @MaxLength(200) score5: string;
  @Transform(trim) @IsString() @MaxLength(200) score3: string;
  @Transform(trim) @IsString() @MaxLength(200) score1: string;

  @IsOptional() @IsBoolean() needsBefore?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;

  /** Contoh foto yang benar */
  @IsOptional() @IsString() @MaxLength(MAX_PHOTO, { message: 'Ukuran foto terlalu besar' })
  exampleBase64?: string;
}

export class SaveTaskPlanDto {
  @IsIn(AUDIENCES) audience: Audience;

  @IsUUID('4', { message: 'Pilih cabang' })
  outletId: string;

  /** Dari pustaka; kosong = tugas tulisan sendiri (title dan photoGuide wajib) */
  @IsOptional() @IsUUID('4', { message: 'Jenis tugas tidak valid' })
  typeId?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  title?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  photoGuide?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true, message: 'Penerima tidak valid' })
  employeeIds?: string[];

  @IsOptional() @IsBoolean() rotate?: boolean;

  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true })
  weekdays?: number[];

  @IsIn(DUES, { message: 'Batas waktu tidak dikenal' })
  due: string;

  @IsOptional() @Matches(HHMM, { message: 'Batas waktu harus HH:mm' })
  dueTime?: string;

  @Matches(YMD, { message: 'Tanggal harus berformat YYYY-MM-DD' })
  startDate: string;

  /** true = hanya di startDate */
  @IsBoolean() once: boolean;
}

export class RateTaskDto {
  @IsInt() @Min(1, { message: 'Nilai 1 sampai 5' }) @Max(5, { message: 'Nilai 1 sampai 5' })
  score: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(300)
  note?: string;
}

export class RetakeTaskDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Tulis apa yang kurang dari fotonya' }) @MaxLength(300)
  note: string;
}

export class SubmitTaskDto {
  @IsString() @IsNotEmpty({ message: 'Foto wajib diambil' }) @MaxLength(MAX_PHOTO, { message: 'Ukuran foto terlalu besar' })
  photoBase64: string;

  @IsOptional() @IsString() @MaxLength(MAX_PHOTO, { message: 'Ukuran foto terlalu besar' })
  beforeBase64?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(300)
  note?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90)
  latitude?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180)
  longitude?: number;
}
