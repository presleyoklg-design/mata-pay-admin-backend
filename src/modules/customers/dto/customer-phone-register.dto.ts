import { IsDateString, IsString, Length, Matches } from 'class-validator';

export class CustomerPhoneRegisterDto {
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone!: string;

  @IsString()
  @Length(2, 120)
  @Matches(/\S/)
  fullName!: string;

  @IsDateString()
  birthDate!: string;

  @IsString()
  @Length(12, 128)
  password!: string;
}
