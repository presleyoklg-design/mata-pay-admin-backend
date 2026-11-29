import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CustomerRequestDecisionDto {
  @IsString()
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason!: string;
}
