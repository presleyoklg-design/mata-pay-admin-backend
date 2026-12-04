import { IsEmail } from 'class-validator';

export class ResendCustomerVerificationDto {
  @IsEmail() email!: string;
}
