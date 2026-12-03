import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateAdminInvitationDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  // SA is deliberately excluded from ordinary invitation flows.
  @IsString()
  @IsIn(['DG', 'ADM', 'RS', 'AG', 'CI', 'SEC', 'AC'])
  roleCode!: string;
}
