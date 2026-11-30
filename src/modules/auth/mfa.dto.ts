import { IsString, Matches, MaxLength } from 'class-validator';

export class AdminMfaLoginDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{40,64}$/)
  challengeToken!: string;

  @IsString()
  @Matches(/^(\d{6}|[A-Fa-f0-9]{16})$/)
  code!: string;
}

export class AdminMfaConfirmDto {
  @IsString()
  @Matches(/^\d{6}$/)
  @MaxLength(6)
  code!: string;
}
