import { IsEmail, MaxLength } from 'class-validator';

export class CustomerEmailDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}
