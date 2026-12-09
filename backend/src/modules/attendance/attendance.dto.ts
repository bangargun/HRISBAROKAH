import { IsLatitude, IsLongitude, IsOptional, IsString, MaxLength } from 'class-validator';

// Base64 dari foto maksimal 2 MB (~2,7 juta karakter)
const MAX_PHOTO_BASE64_LENGTH = 3_000_000;

/**
 * Absen HP staf Kantor: lokasi (dicek radius kantor) dan selfie (dicocokkan wajah terdaftar).
 * Isian boleh kosong di tahap validasi agar kru resto dari aplikasi lama tetap menerima 410
 * "Absen hanya lewat tablet"; kewajibannya diperiksa service setelah dipastikan staf Kantor.
 */
export class OfficeClockDto {
  @IsLatitude({ message: 'Lokasi HP tidak valid' })
  @IsOptional()
  latitude?: number;

  @IsLongitude({ message: 'Lokasi HP tidak valid' })
  @IsOptional()
  longitude?: number;

  @IsString()
  @MaxLength(MAX_PHOTO_BASE64_LENGTH, { message: 'Ukuran foto selfie maksimal 2 MB' })
  @IsOptional()
  photoBase64?: string;
}
