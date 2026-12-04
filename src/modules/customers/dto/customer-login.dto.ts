import { IsEmail, IsString, Length, MaxLength, Matches, ValidateIf } from 'class-validator';

export class CustomerLoginDto {
  @ValidateIf((value: CustomerLoginDto) => !value.phone)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ValidateIf((value: CustomerLoginDto) => !value.email)
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone?: string;

  @IsString()
  @Length(1, 128)
  password!: string;
}
