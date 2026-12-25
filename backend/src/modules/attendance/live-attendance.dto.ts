import { IsString, MaxLength } from 'class-validator';

export class LateContactDto {
  @IsString()
  @MaxLength(100)
  key: string;
}
