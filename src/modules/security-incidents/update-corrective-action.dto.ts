import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CorrectiveActionStatus } from '@prisma/client';

export class UpdateCorrectiveActionDto {
  @IsEnum(CorrectiveActionStatus)
  status!: CorrectiveActionStatus;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  evidenceRef?: string;
}
