import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';

export class AcceptAdminInvitationDto {
  @IsString()
  @Length(40, 64)
  @Matches(/^[A-Za-z0-9_-]+$/)
  token!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(2, 120)
  @Matches(/\\S/)
  fullName!: string;

  @IsString()
  @Length(4, 40)
  @Matches(/^[A-Za-z0-9._-]+$/)
  professionalIdentifier!: string;

  @IsString()
  @Length(12, 128)
  password!: string;
}
