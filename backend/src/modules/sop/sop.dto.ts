import { Transform } from 'class-transformer';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UploadSopDto {
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Judul SOP wajib diisi' })
  @MaxLength(200)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Kategori wajib diisi' })
  @MaxLength(80)
  category: string;
}

export class SetSopActiveDto {
  @IsBoolean()
  isActive: boolean;
}
