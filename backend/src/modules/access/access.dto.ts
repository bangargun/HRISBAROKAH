import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsString, MaxLength, ValidateNested } from 'class-validator';

class RoleAccessItemDto {
  @IsString() @MaxLength(100) module: string;
  @IsBoolean() write: boolean;
  @IsBoolean() allowed: boolean;
}

export class SetRoleAccessDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => RoleAccessItemDto)
  items: RoleAccessItemDto[];
}
