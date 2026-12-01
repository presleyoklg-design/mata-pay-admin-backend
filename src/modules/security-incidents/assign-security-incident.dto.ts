import { IsUUID } from 'class-validator';

export class AssignSecurityIncidentDto {
  @IsUUID()
  assignedToAccountId!: string;
}
