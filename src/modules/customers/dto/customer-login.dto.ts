import { IsEmail, IsString, Length, MaxLength, Matches, ValidateIf } from 'class-validator';

export class CustomerLoginDto {
  @ValidateIf((value: any) => !value.phone)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ValidateIf((value: any) => !value.email)
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone?: string;

  @IsString()
  @Length(1, 128)
  password!: string;
}
