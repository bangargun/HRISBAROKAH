import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsInt,
  Max,
  Min,
  ValidateIf,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { KioskEventType, KioskMethod, RequestType, SickType } from '@prisma/client';
import { MAX_ENROLL_PHOTOS, MIN_ENROLL_PHOTOS } from '../face/face.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreatePairingDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nama tablet wajib diisi' })
  @MaxLength(40, { message: 'Nama tablet maksimal 40 karakter' })
  deviceName: string;
}

export class PairDeviceDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString({ message: 'Kode tidak berlaku' })
  @IsNotEmpty({ message: 'Kode tidak berlaku' })
  @MaxLength(32, { message: 'Kode tidak berlaku' })
  code: string;
}

// Foto absen tablet: JPEG sisi terpanjang 480 px (biasanya < 100 KB). 50 event x foto
// terbesar (180 ribu karakter) ~ 9 MB, muat di batas body rute ini (10 MB, sama dengan
// client_max_body_size Nginx).
export const MAX_KIOSK_PHOTO_BASE64_LENGTH = 180_000;
export const MAX_KIOSK_EVENTS_PER_BATCH = 50;
export const KIOSK_EVENTS_BODY_LIMIT = '10mb';

export class KioskEventDto {
  @IsUUID('all', { message: 'id event harus UUID' })
  id: string;

  @IsUUID('all', { message: 'employeeId harus UUID' })
  employeeId: string;

  @IsEnum(KioskEventType, { message: 'Jenis event tidak dikenal' })
  type: KioskEventType;

  @IsEnum(KioskMethod, { message: 'Metode absen tidak dikenal' })
  method: KioskMethod;

  @IsISO8601({ strict: true }, { message: 'deviceTime harus waktu ISO 8601' })
  deviceTime: string;

  @IsInt({ message: 'offsetAtEventMs harus bilangan bulat' })
  offsetAtEventMs: number;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  localScore?: number;

  @IsString()
  @IsNotEmpty({ message: 'Foto absen wajib disertakan' })
  @MaxLength(MAX_KIOSK_PHOTO_BASE64_LENGTH, { message: 'Ukuran foto absen terlalu besar' })
  photoBase64: string;

  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'PIN harus 6 digit angka' })
  pin?: string;

  // Tablet melihat jamnya mundur / tidak cocok dengan jam monoton saat event dibuat
  @IsOptional()
  @IsBoolean({ message: 'clockSuspect harus boolean' })
  clockSuspect?: boolean;
}

export class KioskEventsDto {
  @IsISO8601({ strict: true }, { message: 'deviceNow harus waktu ISO 8601' })
  deviceNow: string;

  // Selisih jam server - jam tablet yang diukur tablet (GET /kiosk/time) tepat sebelum batch ini.
  // Dipakai bila ada: deviceNow dicap sebelum unggahan yang bisa lama (Nginx menampung body).
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'offsetNowMs harus angka' })
  offsetNowMs?: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'Minimal 1 event' })
  @ArrayMaxSize(MAX_KIOSK_EVENTS_PER_BATCH, { message: `Maksimal ${MAX_KIOSK_EVENTS_PER_BATCH} event per kiriman` })
  @ValidateNested({ each: true })
  @Type(() => KioskEventDto)
  events: KioskEventDto[];
}

export class IdentifyDto {
  @IsString()
  @IsNotEmpty({ message: 'Foto wajib disertakan' })
  @MaxLength(MAX_KIOSK_PHOTO_BASE64_LENGTH, { message: 'Ukuran foto terlalu besar' })
  photoBase64: string;
}

/** Pengajuan cuti / izin / sakit dari tablet, atas nama kru yang baru dikenali wajah atau PIN-nya. */
export class KioskRequestDto {
  @IsUUID('4', { message: 'Karyawan tidak valid' })
  employeeId: string;

  @IsIn([RequestType.CUTI_TAHUNAN, RequestType.CUTI_KHUSUS, RequestType.IZIN, RequestType.SAKIT, RequestType.OFF], {
    message: 'Jenis pengajuan tidak valid',
  })
  type: RequestType;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal mulai harus berformat YYYY-MM-DD' })
  startDate: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal selesai harus berformat YYYY-MM-DD' })
  @IsOptional()
  endDate?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Alasan wajib diisi' })
  @MaxLength(1000)
  reason: string;

  @IsIn([KioskMethod.FACE_LOCAL, KioskMethod.FACE_SERVER, KioskMethod.PIN], { message: 'Metode tidak valid' })
  method: KioskMethod;

  @IsIn([SickType.RAWAT_INAP, SickType.RAWAT_JALAN, SickType.TANPA_SURAT], { message: 'Pilih jenis sakit: rawat inap, rawat jalan, atau tanpa surat' })
  @IsOptional()
  sickType?: SickType;

  @IsString()
  @IsNotEmpty({ message: 'Foto wajib disertakan' })
  @MaxLength(MAX_KIOSK_PHOTO_BASE64_LENGTH, { message: 'Ukuran foto terlalu besar' })
  photoBase64: string;

  @Matches(/^\d{6}$/, { message: 'PIN harus 6 digit' })
  @IsOptional()
  pin?: string;
}

/** Periksa PIN absen langsung (tablet online) sebelum absen diantrekan. */
export class KioskPinCheckDto {
  @IsUUID('4', { message: 'Karyawan tidak valid' })
  employeeId: string;

  @IsString()
  @Matches(/^\d{4,8}$/, { message: 'PIN 4-8 angka' })
  pin: string;
}

/** Daftar wajah sendiri di tablet: kru memilih namanya, memasukkan PIN absen, lalu 3 foto. */
export class KioskFaceEnrollDto {
  @IsUUID('4', { message: 'Karyawan tidak valid' })
  employeeId: string;

  @IsString()
  @Matches(/^\d{4,8}$/, { message: 'PIN 4-8 angka' })
  pin: string;

  @IsArray()
  @ArrayMinSize(MIN_ENROLL_PHOTOS, { message: `Minimal ${MIN_ENROLL_PHOTOS} foto wajah` })
  @ArrayMaxSize(MAX_ENROLL_PHOTOS, { message: `Maksimal ${MAX_ENROLL_PHOTOS} foto wajah` })
  @IsString({ each: true })
  @MaxLength(MAX_KIOSK_PHOTO_BASE64_LENGTH, { each: true, message: 'Ukuran foto terlalu besar' })
  photosBase64: string[];

  @IsBoolean()
  @Equals(true, { message: 'Persetujuan penyimpanan data wajah wajib dicentang' })
  consentConfirmed: boolean;
}

/** Rekap pribadi di tablet: identitas dipastikan ulang dengan wajah atau PIN. */
export class KioskRecapDto {
  @IsUUID('4', { message: 'Karyawan tidak valid' })
  employeeId: string;

  @IsIn([KioskMethod.FACE_LOCAL, KioskMethod.FACE_SERVER, KioskMethod.PIN], { message: 'Metode tidak valid' })
  method: KioskMethod;

  @IsString()
  @IsNotEmpty({ message: 'Foto wajib disertakan' })
  @MaxLength(MAX_KIOSK_PHOTO_BASE64_LENGTH, { message: 'Ukuran foto terlalu besar' })
  photoBase64: string;

  @IsOptional()
  @IsString()
  pin?: string;
}

/** Bukti kru di depan tablet: wajah (foto dicocokkan server) atau PIN absen. */
export class KioskProofDto {
  @IsUUID('4', { message: 'Karyawan tidak valid' })
  employeeId: string;

  @IsIn([KioskMethod.FACE_LOCAL, KioskMethod.FACE_SERVER, KioskMethod.PIN], { message: 'Metode tidak valid' })
  method: KioskMethod;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_KIOSK_PHOTO_BASE64_LENGTH, { message: 'Ukuran foto terlalu besar' })
  photoBase64?: string;

  @IsOptional()
  @IsString()
  pin?: string;
}

/** Tukar giliran istirahat di tablet: yang mengajak dan rekan yang setuju, keduanya dipastikan. */
export class KioskBreakSwapDto {
  @ValidateNested()
  @Type(() => KioskProofDto)
  requester: KioskProofDto;

  @ValidateNested()
  @Type(() => KioskProofDto)
  target: KioskProofDto;
}

/** Galat halaman tablet (untuk diagnosis); hanya dicatat ke log server. */
export class KioskClientErrorDto {
  @IsString()
  @MaxLength(500)
  message: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  stack?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  userAgent?: string;
}

/** Absen kru resto dari HP sendiri: jenis absen dan selfie. */
export class PhoneAttendanceDto {
  @IsEnum(KioskEventType, { message: 'Jenis absen tidak dikenal' })
  type: KioskEventType;

  @IsString()
  @IsNotEmpty({ message: 'Foto selfie wajib disertakan' })
  @MaxLength(MAX_KIOSK_PHOTO_BASE64_LENGTH, { message: 'Ukuran foto selfie terlalu besar' })
  photoBase64: string;
}

/** Jam istirahat kru hari ini diatur dari tablet cabang (tanpa wajah / PIN, keputusan pemilik). */
export class KioskBreakTimeChangeDto {
  @IsUUID('4', { message: 'Kru tidak valid' })
  employeeId: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Format jam harus HH:mm, misalnya 14:00' })
  start: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Format jam harus HH:mm, misalnya 17:00' })
  end: string;
}

/** Lembur tanpa istirahat di tablet. Tanpa action = hanya membuka daftar hari ini. */
export class KioskSkipBreakDto {
  @IsOptional()
  @IsIn(['order', 'cancel', 'pay'], { message: 'Aksi tidak dikenal' })
  action?: 'order' | 'cancel' | 'pay';

  @ValidateIf((o) => !!o.action)
  @IsUUID('4', { message: 'Kru tidak valid' })
  employeeId?: string;

  @ValidateIf((o) => o.action === 'order')
  @IsInt({ message: 'Jam lembur harus bilangan bulat' })
  @Min(1, { message: 'Jam lembur minimal 1' })
  @Max(12, { message: 'Jam lembur paling banyak 12' })
  hours?: number;

  // Yang memerintah (Kepala Cabang / Supervisor) atau kasir yang membayar; tidak perlu di mode pengawas
  @IsOptional()
  @ValidateNested()
  @Type(() => KioskProofDto)
  by?: KioskProofDto;
}

export class KioskBreakTimesDto {
  // Kosong = hanya membuka daftar giliran hari ini
  @IsOptional()
  @ValidateNested()
  @Type(() => KioskBreakTimeChangeDto)
  change?: KioskBreakTimeChangeDto;
}
