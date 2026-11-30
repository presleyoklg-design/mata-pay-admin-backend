import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

export class VerifyCorrectiveActionDto {
  @IsBoolean()
  approved!: boolean;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  note!: string;
}
