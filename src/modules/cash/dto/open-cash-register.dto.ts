import { IsNumber, IsString, Matches, Max, Min, MaxLength } from 'class-validator';

export class OpenCashRegisterDto {
  @IsString()
  @Matches(/^[A-Z0-9_-]{3,24}$/)
  registerCode!: string;

  @IsString()
  @Matches(/^[A-Z0-9_-]{2,24}$/)
  branchCode!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  openingFloat!: number;
}