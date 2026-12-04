import { IsEmail, IsString, Length } from 'class-validator';

export class CustomerLoginDto {
  @IsEmail() email!: string;
  @IsString() @Length(1, 128) password!: string;
}
