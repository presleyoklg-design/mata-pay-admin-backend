import { IsISO8601, IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class AssignCustomerCaseDto {
  @IsUUID()
  assignedAdminId!: string;

  @IsString()
  @Length(8, 500)
  reason!: string;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}
