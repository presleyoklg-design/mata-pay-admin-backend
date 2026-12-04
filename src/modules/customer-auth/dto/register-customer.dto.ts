import { IsEmail, IsEnum, IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export enum CustomerGenderInput {
  MAN = 'MAN',
  WOMAN = 'WOMAN',
  BUSINESS = 'BUSINESS',
}

export class RegisterCustomerDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'Le téléphone doit être au format international, par exemple +24206XXXXXXX.' })
  phone!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  neighborhood?: string;

  @IsOptional()
  @IsISO8601()
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  birthPlace?: string;

  @IsOptional()
  @IsEnum(CustomerGenderInput)
  gender?: CustomerGenderInput;
}
