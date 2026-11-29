import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE_TIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

export class SaveAnnouncementDto {
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Judul wajib diisi' })
  @MaxLength(150)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Isi pengumuman wajib diisi' })
  @MaxLength(5000)
  body: string;

  /** Kosong = semua cabang */
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true, message: 'Cabang tidak valid' })
  outletIds: string[];

  @IsBoolean()
  ticker: boolean;

  @Matches(DATE_TIME, { message: 'Waktu mulai tidak valid' })
  @IsOptional()
  startsAt?: string;

  /** Kosong / null = tanpa batas */
  @Matches(DATE_TIME, { message: 'Waktu selesai tidak valid' })
  @IsOptional()
  endsAt?: string | null;
}
