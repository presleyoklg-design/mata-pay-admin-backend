import { AdminTaskStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateAdminTaskStatusDto {
  @IsEnum(AdminTaskStatus)
  status!: AdminTaskStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
