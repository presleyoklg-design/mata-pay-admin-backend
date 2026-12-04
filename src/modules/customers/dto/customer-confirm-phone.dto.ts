import { IsString, Matches } from 'class-validator';

export class CustomerConfirmPhoneDto {
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}
