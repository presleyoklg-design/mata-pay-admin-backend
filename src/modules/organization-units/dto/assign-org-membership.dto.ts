import { AdminOrgMembershipRole } from '@prisma/client';
import { IsEnum, IsUUID } from 'class-validator';
export class AssignOrgMembershipDto {
 @IsUUID() adminAccountId!: string;
 @IsEnum(AdminOrgMembershipRole) role!: AdminOrgMembershipRole;
}