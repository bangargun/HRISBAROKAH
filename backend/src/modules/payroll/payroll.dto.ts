import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class PayrollPeriodDto {
  @IsUUID('4', { message: 'Cabang tidak valid' })
  outletId: string;

  @Type(() => Number)
  @IsInt()
  @Min(2020)
  @Max(2100)
  year: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Bulan harus 1-12' })
  @Max(12, { message: 'Bulan harus 1-12' })
  month: number;
}

const money = { message: 'Nominal harus angka 0 atau lebih' };

export class UpdatePayrollSettingsDto {
  @IsNumber() @Min(0, money) @IsOptional() basicSalaryProbation?: number;
  @IsNumber() @Min(0, money) @IsOptional() basicSalaryRegular?: number;
  @IsInt() @Min(0) @Max(24) @IsOptional() probationMonths?: number;
  @IsNumber() @Min(0, money) @IsOptional() mealAllowancePerDay?: number;
  @IsNumber() @Min(0, money) @IsOptional() latePenaltyPerMinute?: number;
  @IsNumber() @Min(0, money) @IsOptional() tenureAllowanceMonth7?: number;
  @IsNumber() @Min(0, money) @IsOptional() tenureAllowanceMonth13?: number;
  @IsNumber() @Min(0, money) @IsOptional() tenureAllowanceMonth19?: number;
  @IsNumber() @Min(0, money) @IsOptional() tenureAllowanceStep?: number;
  @IsInt() @Min(0) @Max(100, { message: 'Batas kasbon 0-100%' }) @IsOptional() kasbonMaxPercent?: number;
  @IsInt() @Min(0) @Max(31) @IsOptional() kasbonOpenAfterPayday?: number;
  @IsInt() @Min(0) @Max(31) @IsOptional() kasbonCloseBeforePayday?: number;
  @IsInt() @Min(0) @Max(60) @IsOptional() kasbonMinMonths?: number;
  @IsNumber() @Min(0, money) @IsOptional() kpiIncentiveGradeA?: number;
  @IsNumber() @Min(0, money) @IsOptional() headIncentiveGradeA?: number;
  @IsNumber() @Min(0, money) @IsOptional() familyAllowance?: number;
  @IsInt() @Min(0) @Max(31) @IsOptional() offQuota?: number;
  @IsNumber() @Min(0, money) @IsOptional() attendanceAllowancePerDay?: number;
  @IsNumber() @Min(0, money) @IsOptional() weekendOffFine?: number;
  @IsNumber() @Min(0, money) @IsOptional() holidayOffFine?: number;
  @IsNumber() @Min(0, money) @IsOptional() excessOffFineStaff?: number;
  @IsNumber() @Min(0, money) @IsOptional() excessOffFineLeader?: number;
  @IsNumber() @Min(0, money) @IsOptional() fineShortNotice?: number;
  @IsNumber() @Min(0, money) @IsOptional() fineSickNoLetter?: number;
  @IsNumber() @Min(0, money) @IsOptional() fineHalfDay?: number;
  @IsNumber() @Min(0, money) @IsOptional() fineQuarterDay?: number;
  @IsNumber() @Min(0, money) @IsOptional() breakLatePenaltyPerMinute?: number;
  @IsInt() @Min(0) @Max(120) @IsOptional() breakLateDailyTolerance?: number;
  @IsInt() @Min(0) @Max(600) @IsOptional() breakLateMonthlyTolerance?: number;
  @IsNumber() @Min(0, money) @IsOptional() officeAbsentFine?: number;
  @IsNumber() @Min(0, money) @IsOptional() overtimePerDay?: number;
  @IsNumber() @Min(0, money) @IsOptional() overtimeMaxPerPeriod?: number;
  @IsNumber() @Min(0, money) @IsOptional() cashOvertimePerHour?: number;
  @IsInt() @Min(1) @Max(12) @IsOptional() cashOvertimeHours?: number;
  @IsNumber() @Min(0, money) @IsOptional() skipBreakPerHour?: number;
}

export class PayrollYearMonthDto {
  @Type(() => Number) @IsInt() @Min(2020) @Max(2100) year: number;
  @Type(() => Number) @IsInt() @Min(1, { message: 'Bulan harus 1-12' }) @Max(12, { message: 'Bulan harus 1-12' }) month: number;
}

/** Penyesuaian manual satu baris draf gaji. */
export class PayrollAdjustmentDto {
  @IsNumber() @Min(0, money) serviceCharge: number;
  @IsNumber() @Min(0, money) otherEarning: number;
  @IsNumber() @Min(0, money) sanctionDeduction: number;
  @IsNumber() @Min(0, money) bpjsKesehatan: number;
  @IsNumber() @Min(0, money) bpjsKetenagakerjaan: number;
  @IsNumber() @Min(0, money) otherDeduction: number;
  @IsOptional() @IsNumber() @Min(0, money) stockFineDeduction?: number;
  @IsOptional() @IsNumber() @Min(0, money) monthlyBonus?: number;
  @IsOptional() @IsNumber() @Min(0, money) dailyBonus?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => SopFineDto) sopFines?: SopFineDto[];
  /** Angka otomatis yang diganti ({ kolom: nominal }); kolom yang tidak disebut kembali otomatis. Kosong = tidak diubah. */
  @IsOptional() @IsObject() overrides?: Record<string, number>;
  @IsOptional() @IsString() @MaxLength(500) adjustmentNote?: string | null;
}

/** Isian manual gaji staf Kantor; jadi template periode berikutnya. */
export class OfficePayrollAdjustmentDto {
  @IsNumber() @Min(0, money) basicSalary: number;
  @IsNumber() @Min(0, money) tenureAllowance: number;
  @IsNumber() @Min(0, money) transportAllowance: number;
  @IsNumber() @Min(0, money) bonusIncentive: number;
  @IsNumber() @Min(0, money) kasbonDeduction: number;
  @IsOptional() @IsString() @MaxLength(500) adjustmentNote?: string | null;
}

export class SopFineDto {
  @IsString() code: string;
  @IsInt() @Min(0) @Max(31) qty: number;
}
