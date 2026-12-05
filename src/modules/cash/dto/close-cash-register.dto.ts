import { IsNumber, Max, Min } from 'class-validator';

export class CloseCashRegisterDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  declaredAmount!: number;
}