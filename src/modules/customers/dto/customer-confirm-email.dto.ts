import { IsEmail, Matches, MaxLength } from 'class-validator';

export class CustomerConfirmEmailDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @Matches(/^\\d{6}$/)
  code!: string;
}
