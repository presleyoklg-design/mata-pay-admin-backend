import { CustomerGender } from '@prisma/client';
import {
  IsEmail, IsEnum, IsISO8601, IsOptional, IsString, Length, Matches, MaxLength, MinLength,
} from 'class-validator';

export class CustomerRegisterDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(2, 120)
  @Matches(/\S/)
  fullName!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9 ()-]{7,24}$/)
  phone?: string;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthDate!: string;

  @IsString()
  @Length(2, 120)
  @Matches(/\S/)
  birthPlace!: string;

  @IsEnum(CustomerGender)
  gender!: CustomerGender;

  @IsString()
  @Length(2, 80)
  country!: string;

  @IsString()
  @Length(2, 100)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  neighborhood?: string;
}
