import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateCustomerStatusDto {
  @IsString()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status!: 'ACTIVE' | 'SUSPENDED';

  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason!: string;
}
