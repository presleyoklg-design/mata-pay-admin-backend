import { IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class CustomerLoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(1, 128)
  password!: string;
}
