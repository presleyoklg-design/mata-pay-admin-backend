import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { SecurityIncidentSeverity } from '@prisma/client';

export class CreateSecurityIncidentDto {
  @IsEnum(SecurityIncidentSeverity)
  severity!: SecurityIncidentSeverity;

  @IsString()
  @MinLength(3)
  @MaxLength(80)
  category!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(160)
  summary!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  description!: string;
}
