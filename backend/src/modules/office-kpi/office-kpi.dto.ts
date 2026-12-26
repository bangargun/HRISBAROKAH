import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsDefined, IsInt, IsLatitude, IsLongitude, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

const Weight = () => (target: object, key: string) => {
  IsInt({ message: 'Bobot harus bilangan bulat' })(target, key);
  Min(0, { message: 'Bobot tidak boleh minus' })(target, key);
  Max(100, { message: 'Bobot paling banyak 100' })(target, key);
};
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class OfficeWeightsDto {
  @Weight() visits: number;
  @Weight() reports: number;
  @Weight() opname: number;
  @Weight() attendance: number;
  @Weight() clock: number;
  @Weight() kasbon: number;
  @Weight() quran: number;
  @Weight() prayer: number;
}

export class OfficeAdminDto {
  @IsUUID() employeeId: string;
  @IsArray() @ArrayUnique() @IsUUID(undefined, { each: true }) outletIds: string[];
}

export class SaveOfficeKpiDto {
  @IsDefined() @ValidateNested() @Type(() => OfficeWeightsDto) weights: OfficeWeightsDto;
  @IsInt() @Min(5, { message: 'Lama kunjungan minimal 5 menit' }) @Max(480) minVisitMins: number;
  @IsInt() @Min(50, { message: 'Jarak minimal 50 meter' }) @Max(2000) visitRadiusM: number;
  @Matches(YMD, { message: 'Tanggal mulai tidak valid' }) startDate: string;
  /** Hanya admin yang disebut di sini yang diubah */
  @IsArray() @ValidateNested({ each: true }) @Type(() => OfficeAdminDto) admins: OfficeAdminDto[];
}

/** Tanpa bulan = periode gaji yang sedang berjalan. */
export class OfficeKpiQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(2026) @Max(2099) year?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12) month?: number;
}

export class ManualVisitDto {
  @IsUUID() employeeId: string;
  @IsUUID() outletId: string;
  @Matches(YMD, { message: 'Tanggal tidak valid' }) date: string;
  @Matches(TIME, { message: 'Jam masuk tidak valid' }) start: string;
  @Matches(TIME, { message: 'Jam pulang tidak valid' }) end: string;
  @IsString() @MinLength(5, { message: 'Tulis alasannya, minimal 5 huruf' }) @MaxLength(200) note: string;
}

export class VisitDto {
  @IsUUID() outletId: string;
  @IsLatitude({ message: 'Lokasi HP tidak terbaca. Nyalakan lokasi lalu coba lagi.' }) latitude: number;
  @IsLongitude({ message: 'Lokasi HP tidak terbaca. Nyalakan lokasi lalu coba lagi.' }) longitude: number;
  @IsString({ message: 'Foto selfie wajib disertakan' }) @MaxLength(3_000_000, { message: 'Ukuran foto selfie maksimal 2 MB' }) photoBase64: string;
}
