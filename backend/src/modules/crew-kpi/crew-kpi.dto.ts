import { Type } from 'class-transformer';
import { IsDefined, IsInt, IsOptional, Max, Min, ValidateBy, ValidateNested } from 'class-validator';

const Weight = () => (target: object, key: string) => {
  IsInt({ message: 'Bobot harus bilangan bulat' })(target, key);
  Min(0, { message: 'Bobot tidak boleh minus' })(target, key);
  Max(100, { message: 'Bobot paling banyak 100' })(target, key);
};
const YearMonth = () =>
  ValidateBy({ name: 'yearMonth', validator: { validate: (v) => Number.isInteger(v) && v >= 202601 && v <= 209912 && v % 100 >= 1 && v % 100 <= 12, defaultMessage: () => 'Bulan tidak valid' } });

export class CrewWeightsDto {
  @Weight() tasks: number;
  @Weight() survey: number;
  @Weight() disciplineIn: number;
  @Weight() disciplineBreak: number;
  @Weight() quiz: number;
  @Weight() quran: number;
  @Weight() prayer: number;
  @Weight() training: number;
}

export class SaveCrewKpiSettingsDto {
  /** Tahun*100+bulan gaji; kosong = belum dimulai */
  @IsOptional() @YearMonth() trialFrom?: number | null;
  @IsOptional() @YearMonth() payFrom?: number | null;

  @IsDefined() @ValidateNested() @Type(() => CrewWeightsDto)
  weights: CrewWeightsDto;

  @IsInt() @Min(1) @Max(100) minTasks: number;
  @IsInt() @Min(5) @Max(60) prayerMinutes: number;
  @IsInt() @Min(15) @Max(120) fridayMinutes: number;
  @IsInt() @Min(0) @Max(15) excuseMaxDays: number;
}
