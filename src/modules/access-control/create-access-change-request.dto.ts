import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateAccessChangeRequestDto {
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]{1,15}$/)
  roleCode!: string;

  @IsOptional()
  @IsUUID()
  targetAccountId?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z][a-z0-9._-]{2,127}$/)
  permissionCode?: string;

  @IsString()
  @MinLength(15)
  @MaxLength(2000)
  reason!: string;
}
