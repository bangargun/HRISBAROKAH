import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AUTO_KEYS, SCORECARDS } from './kpi.defaults';

export class KpiMonthDto {
  @Type(() => Number) @IsInt() @Min(2020) @Max(2100)
  year: number;

  @Type(() => Number) @IsInt() @Min(1, { message: 'Bulan harus 1-12' }) @Max(12, { message: 'Bulan harus 1-12' })
  month: number;
}

export class KpiSheetQueryDto extends KpiMonthDto {
  @IsIn(SCORECARDS, { message: 'Scorecard tidak dikenal' })
  scorecard: string;

  /** Id cabang untuk Kepala Cabang; kosong untuk scorecard perusahaan/departemen */
  @IsOptional() @IsString() @MaxLength(64)
  scopeId?: string;
}

export class KpiEntryDto {
  @IsString() @MaxLength(64)
  indicatorId: string;

  @IsOptional() @IsNumber({}, { message: 'Target harus angka' })
  target?: number | null;

  @IsOptional() @IsNumber({}, { message: 'Capaian harus angka' })
  actual?: number | null;
}

export class SaveKpiEntriesDto extends KpiSheetQueryDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => KpiEntryDto)
  entries: KpiEntryDto[];
}

export class KpiSheetActionDto extends KpiSheetQueryDto {
  @IsIn(['lock', 'validate', 'unlock'], { message: 'Aksi tidak dikenal' })
  action: 'lock' | 'validate' | 'unlock';
}

export class OmzetTargetDto {
  @IsString() @MaxLength(64)
  outletId: string;

  /** Kosong = target dihapus */
  @IsOptional() @IsNumber({}, { message: 'Target harus angka' }) @Min(1, { message: 'Target harus lebih dari 0' }) @Max(1_000_000_000_000)
  target?: number | null;
}

export class SaveOmzetTargetsDto extends KpiMonthDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => OmzetTargetDto)
  targets: OmzetTargetDto[];
}

export class KpiIndicatorDto {
  @IsOptional() @IsString() @MaxLength(64)
  id?: string;

  @IsOptional() @IsString() @MaxLength(20)
  code?: string | null;

  @IsString() @MaxLength(60)
  area: string;

  @IsString() @MaxLength(120)
  name: string;

  @IsOptional() @IsString() @MaxLength(300)
  definition?: string;

  @IsOptional() @IsString() @MaxLength(60)
  pic?: string;

  @IsIn(['RP', 'PERCENT', 'NUMBER'])
  unit: string;

  @IsIn(['HIGHER', 'LOWER'])
  direction: string;

  @IsNumber({}, { message: 'Bobot harus angka' }) @Min(0) @Max(100)
  weight: number;

  @IsIn(['MANUAL', 'MRIS', 'AUTO'])
  source: string;

  @IsOptional() @IsIn([...AUTO_KEYS, null])
  autoKey?: string | null;

  @IsOptional() @IsNumber()
  defaultTarget?: number | null;

  @IsOptional() @IsNumber() @Min(0)
  tolerance?: number | null;

  @IsOptional() @IsBoolean()
  active?: boolean;
}

export class SaveKpiIndicatorsDto {
  @IsIn(SCORECARDS, { message: 'Scorecard tidak dikenal' })
  scorecard: string;

  @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => KpiIndicatorDto)
  indicators: KpiIndicatorDto[];
}
