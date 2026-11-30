import { IsIn, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateAccountLifecycleRequestDto {
  @IsIn(['ACTIVATE', 'SUSPEND', 'REACTIVATE', 'DISABLE'])
  action!: 'ACTIVATE' | 'SUSPEND' | 'REACTIVATE' | 'DISABLE';

  @IsUUID()
  targetAccountId!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}
