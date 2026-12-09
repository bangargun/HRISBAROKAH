import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateHolidayDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal harus berformat YYYY-MM-DD' })
  date: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Nama libur wajib diisi' })
  @MaxLength(100)
  name: string;

  /** Tanggal merah keagamaan: staf Kantor libur */
  @IsBoolean() @IsOptional() religious?: boolean;
}

export class UpdateHolidayDto {
  @IsBoolean() religious: boolean;
}
