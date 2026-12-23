import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsInt,
  IsPositive,
  IsUUID,
  Matches,
  Max,
  IsString,
  Min,
} from 'class-validator';
import { RequestType, SickType } from '@prisma/client';

// Batas teknis agar nominal tidak melampaui kolom database; batas kebijakan diatur lewat persetujuan
const MAX_KASBON_AMOUNT = 100_000_000;
const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}(T.*)?$/;

export class CreateKasbonDto {
  @IsNumber()
  @IsPositive({ message: 'Nominal kasbon harus lebih dari 0' })
  @Max(MAX_KASBON_AMOUNT, { message: 'Nominal kasbon maksimal Rp 100.000.000' })
  amount: number;

  // Diabaikan: kasbon selalu dipotong sekaligus di gaji berikutnya (aplikasi lama masih mengirimnya)
  @IsInt()
  @IsOptional()
  tenorMonths?: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tanggal kebutuhan wajib diisi (YYYY-MM-DD)' })
  neededDate: string;

  @IsString()
  @IsNotEmpty({ message: 'Alasan kasbon wajib diisi' })
  reason: string;
}

export class CreateGeneralRequestDto {
  @IsEnum(RequestType)
  type: RequestType;

  // YYYY-MM-DD atau ISO datetime; yang dipakai hanya bagian tanggalnya.
  // Wajib: cuti, izin, sakit, lembur dan tukar shift selalu untuk tanggal tertentu.
  @Matches(DATE_PREFIX, { message: 'Tanggal mulai harus berformat YYYY-MM-DD' })
  startDate: string;

  @Matches(DATE_PREFIX, { message: 'Tanggal selesai harus berformat YYYY-MM-DD' })
  @IsOptional()
  endDate?: string;

  @IsString()
  @IsNotEmpty({ message: 'Keterangan pengajuan wajib diisi' })
  reason: string;

  @IsString()
  @IsOptional()
  attachmentUrl?: string;

  // Wajib untuk sakit (SOP-HR-006): rawat inap dibayar 3 hari pertama, rawat jalan tidak dibayar
  @IsEnum(SickType, { message: 'Pilih jenis sakit: rawat inap atau rawat jalan' })
  @IsOptional()
  sickType?: SickType;

  @IsString()
  @IsOptional()
  targetEmployeeId?: string; // Khusus tukar shift
}

/** Libur yang dicatat admin atas nama karyawan (langsung disetujui). */
export class AddLeaveDto extends CreateGeneralRequestDto {
  @IsUUID('all', { message: 'Pilih karyawan' })
  employeeId: string;
}

export class ApprovalActionDto {
  @IsIn(['APPROVE', 'REJECT'], { message: 'Aksi harus APPROVE atau REJECT' })
  action: 'APPROVE' | 'REJECT';

  @IsString()
  @IsOptional()
  notes?: string;
}
