import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class UpdateCustomerProfileDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  @Matches(/\\S/)
  fullName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\\+?[0-9 ()-]{7,24}$/)
  phone?: string | null;
}
