import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { SecurityIncidentStatus } from '@prisma/client';

export class UpdateSecurityIncidentStatusDto {
  @IsEnum(SecurityIncidentStatus)
  status!: SecurityIncidentStatus;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  resolutionSummary?: string;
}
