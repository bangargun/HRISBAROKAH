import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LegalDocType } from '@prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export class CreateLegalDocDto {
  @IsEnum(LegalDocType, { message: 'Jenis surat tidak valid' })
  docType: LegalDocType;

  @IsUUID('4', { message: 'Karyawan tidak valid' })
  @IsOptional()
  employeeId?: string;

  @IsUUID('4', { message: 'Jabatan tujuan tidak valid' })
  @IsOptional()
  targetPositionId?: string;

  @IsUUID('4', { message: 'Cabang tujuan tidak valid' })
  @IsOptional()
  targetOutletId?: string;

  @Type(() => Number)
  @IsInt({ message: 'Nominal gaji harus angka bulat' })
  @Min(0)
  @IsOptional()
  salaryAmount?: number;

  @Transform(trim)
  @IsString()
  @MaxLength(300)
  @IsOptional()
  audience?: string;

  @Transform(trim)
  @IsString()
  @MaxLength(200)
  @IsOptional()
  subject?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Judul surat wajib diisi' })
  @MaxLength(200)
  title: string;

  @Matches(YMD, { message: 'Tanggal berlaku harus berformat YYYY-MM-DD' })
  effectiveDate: string;

  @Matches(YMD, { message: 'Tanggal berakhir harus berformat YYYY-MM-DD' })
  @IsOptional()
  expiredDate?: string;

  /** Khusus kontrak karyawan tetap */
  @IsInt()
  @Min(0)
  @Max(3, { message: 'Masa percobaan paling lama 3 bulan' })
  @IsOptional()
  probationMonths?: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nama penanda tangan wajib diisi' })
  @MaxLength(100)
  signatoryName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Jabatan penanda tangan wajib diisi' })
  @MaxLength(100)
  signatoryRole: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Isi surat wajib diisi' })
  @MaxLength(20000)
  contentBody: string;

  /** Kontrak: "Singkatnya" per pasal, urut sesuai isi; kosong untuk pasal yang diubah sendiri oleh HR */
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  @IsOptional()
  articleSummaries?: string[];

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  @IsOptional()
  considerations?: string[];

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  @IsOptional()
  decisions?: string[];
}

export class CancelLegalDocDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Alasan pembatalan wajib diisi' })
  @MaxLength(500)
  reason: string;
}

const HASH = /^[0-9a-f]{64}$/;

/** Jawaban kru untuk satu pasal (atau data dirinya), terikat ke isi yang dibacanya */
export class AnswerContractDto {
  @Matches(HASH, { message: 'Pasal tidak valid' })
  hash: string;

  @IsBoolean()
  agreed: boolean;

  @Transform(trim)
  @IsString()
  @MaxLength(500)
  @IsOptional()
  reason?: string;
}

export class SignContractDto {
  @IsString()
  @MaxLength(20)
  code: string;

  @IsString()
  @IsNotEmpty({ message: 'Ambil selfie dulu' })
  @MaxLength(3_000_000, { message: 'Ukuran selfie terlalu besar' })
  selfieBase64: string;

  @IsString()
  @IsNotEmpty({ message: 'Tanda tangani dulu' })
  @MaxLength(500_000, { message: 'Ukuran tanda tangan terlalu besar' })
  signatureBase64: string;
}

export class ReplyObjectionDto {
  @Matches(HASH, { message: 'Pasal tidak valid' })
  hash: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Jawaban wajib diisi' })
  @MaxLength(500)
  reply: string;
}

export class PublishRulesDto {
  @Matches(YMD, { message: 'Tanggal berlaku harus YYYY-MM-DD' })
  effectiveDate: string;

  /** Naskah yang dilihat HR saat menekan Terbitkan; ditolak bila angkanya sudah berubah. */
  @IsString()
  @MaxLength(64)
  hash: string;
}
