import { IsIn } from 'class-validator';

export class OpenSavingsAccountDto {
  @IsIn(['SIMPLE', 'BLOCKED', 'MOBIKISI'])
  productType!: 'SIMPLE' | 'BLOCKED' | 'MOBIKISI';
}
