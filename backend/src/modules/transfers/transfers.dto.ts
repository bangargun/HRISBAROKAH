import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateTransferDto {
  @IsUUID('4', { message: 'Cabang tujuan tidak valid' })
  toOutletId: string;

  @IsUUID('4', { message: 'Jabatan tidak valid' })
  @IsOptional()
  toPositionId?: string;

  @Matches(YMD, { message: 'Tanggal berlaku harus berformat YYYY-MM-DD' })
  effectiveDate: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Alasan mutasi wajib diisi' })
  @MaxLength(500)
  reason: string;

  // Terbitkan SK Mutasi sekaligus (nomor surat otomatis)
  @Type(() => Boolean)
  @IsBoolean()
  @IsOptional()
  createDoc?: boolean;

  @ValidateIf((o) => o.createDoc)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nama penanda tangan SK wajib diisi' })
  @MaxLength(100)
  signatoryName?: string;

  @ValidateIf((o) => o.createDoc)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Jabatan penanda tangan SK wajib diisi' })
  @MaxLength(100)
  signatoryRole?: string;
}
