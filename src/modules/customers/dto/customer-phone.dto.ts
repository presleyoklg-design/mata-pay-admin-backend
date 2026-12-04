import { IsString, Matches } from 'class-validator';

export class CustomerPhoneDto {
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone!: string;
}
