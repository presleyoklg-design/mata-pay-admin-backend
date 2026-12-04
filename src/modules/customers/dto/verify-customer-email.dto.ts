import { IsEmail, Matches } from 'class-validator';

export class VerifyCustomerEmailDto {
  @IsEmail() email!: string;
  @Matches(/^\d{6}$/) code!: string;
}
