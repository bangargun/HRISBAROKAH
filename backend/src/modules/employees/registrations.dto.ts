import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { EmploymentStatus } from '@prisma/client';
import { GENDERS, MARITAL_STATUSES, RELIGIONS } from './employees.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
const trimText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const digits = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/[\s.-]/g, '') : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// 08xx / 628xx / +628xx, 10-15 digit
const PHONE = /^(\+62|62|0)8\d{7,12}$/;

/** Isian formulir data karyawan dari link publik. Semua wajib kecuali email. */
export class SubmitRegistrationDto {
  @IsString()
  @Matches(/^[A-Za-z0-9]{24}$/, { message: 'Link tidak berlaku' })
  code: string;

  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Nama lengkap wajib diisi' })
  @MaxLength(100)
  fullName: string;

  @Transform(digits)
  @Matches(/^\d{16}$/, { message: 'NIK harus 16 digit angka sesuai KTP' })
  nik: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Tempat lahir wajib diisi' })
  @MaxLength(60)
  birthPlace: string;

  @Matches(DATE, { message: 'Tanggal lahir harus berformat YYYY-MM-DD' })
  birthDate: string;

  @IsIn(GENDERS, { message: 'Pilih jenis kelamin' })
  gender: string;

  @IsIn(RELIGIONS, { message: 'Pilih agama' })
  religion: string;

  @IsIn(MARITAL_STATUSES, { message: 'Pilih status pernikahan' })
  maritalStatus: string;

  @IsInt({ message: 'Jumlah tanggungan harus angka' })
  @Min(0)
  @Max(20, { message: 'Jumlah tanggungan maksimal 20' })
  dependents: number;

  @Transform(digits)
  @Matches(PHONE, { message: 'Nomor HP tidak valid (contoh 081234567890)' })
  phone: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value))
  @IsEmail({}, { message: 'Format email tidak valid' })
  @MaxLength(100)
  @IsOptional()
  email?: string | null;

  @Transform(trimText)
  @IsString()
  @MinLength(10, { message: 'Tulis alamat KTP lengkap' })
  @MaxLength(300)
  address: string;

  @Transform(trimText)
  @IsString()
  @MinLength(10, { message: 'Tulis alamat domisili lengkap' })
  @MaxLength(300)
  domicileAddress: string;

  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Nama kontak darurat wajib diisi' })
  @MaxLength(100)
  emergencyName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Hubungan kontak darurat wajib diisi' })
  @MaxLength(40)
  emergencyRelation: string;

  @Transform(digits)
  @Matches(PHONE, { message: 'Nomor HP kontak darurat tidak valid' })
  emergencyPhone: string;

  @IsUUID('4', { message: 'Pilih cabang' })
  outletId: string;

  @IsUUID('4', { message: 'Pilih jabatan' })
  positionId: string;

  @Matches(DATE, { message: 'Tanggal mulai kerja harus berformat YYYY-MM-DD' })
  joinDate: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nama bank wajib diisi' })
  @MaxLength(60)
  bankName: string;

  @Transform(digits)
  @Matches(/^\d{5,30}$/, { message: 'Nomor rekening 5-30 digit angka' })
  bankAccountNumber: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nama pemilik rekening wajib diisi' })
  @MaxLength(100)
  bankAccountHolder: string;

  /** Selfie JPEG/PNG base64 (boleh data URI), maks 2 MB */
  @IsString()
  @IsNotEmpty({ message: 'Ambil foto wajah' })
  @MaxLength(3_000_000)
  selfie: string;

  @Equals(true, { message: 'Centang persetujuan pemakaian data pribadi' })
  consent: boolean;
}

/** Penyesuaian HR saat menerima; kosong = pakai isian formulir (baru) atau data sekarang (terdaftar). */
export class AcceptRegistrationDto {
  @IsUUID('4', { message: 'Cabang tidak valid' })
  @IsOptional()
  outletId?: string;

  @IsUUID('4', { message: 'Jabatan tidak valid' })
  @IsOptional()
  positionId?: string;

  @IsEnum(EmploymentStatus)
  @IsOptional()
  status?: EmploymentStatus;

  @Matches(DATE, { message: 'Tanggal masuk harus berformat YYYY-MM-DD' })
  @IsOptional()
  joinDate?: string;
}
