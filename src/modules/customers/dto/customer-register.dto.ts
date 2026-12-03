import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class CustomerRegisterDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(2, 120)
  @Matches(/\\S/)
  fullName!: string;

  @IsString()
  @Length(12, 128)
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9 ()-]{7,24}$/)
  phone?: string;
}
