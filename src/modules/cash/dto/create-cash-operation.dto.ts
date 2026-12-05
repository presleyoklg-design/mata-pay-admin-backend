import { IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CashOperationType } from '@prisma/client';

export class CreateCashOperationDto {
  @IsString()
  @MaxLength(64)
  savingsAccountNumber!: string;

  @IsString()
  @MaxLength(24)
  registerCode!: string;

  @IsEnum(CashOperationType)
  type!: CashOperationType;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(100000000)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}