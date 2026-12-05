import { IsUUID } from 'class-validator';
export class AssignOrgMembershipDto {
 @IsUUID() adminAccountId!: string;
}