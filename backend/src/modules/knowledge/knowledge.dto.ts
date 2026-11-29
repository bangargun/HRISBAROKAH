import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SaveKnowledgeDto {
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Judul wajib diisi' })
  @MaxLength(200)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Kategori wajib diisi' })
  @MaxLength(60)
  category: string;

  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Isi artikel terlalu pendek' })
  @MaxLength(50_000)
  body: string;

  @IsBoolean()
  isPublished: boolean;

  /** Gambar sampul baru (JPEG/PNG base64, maks 2 MB); null = hapus sampul; tidak dikirim = tetap */
  @IsString()
  @MaxLength(3_000_000)
  @IsOptional()
  cover?: string | null;
}
