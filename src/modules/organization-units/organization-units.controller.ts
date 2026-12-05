import {Body,Controller,Get,Param,ParseUUIDPipe,Patch,Post,Req} from '@nestjs/common';
import {AdminAuthenticatedRequest} from '../auth/admin-authenticated-principal';
import {RequireAdminPermissions} from '../access-control/require-admin-permissions.decorator';
import {CreateOrgUnitDto} from './dto/create-org-unit.dto';
import {AssignOrgMembershipDto} from './dto/assign-org-membership.dto';
import {OrganizationUnitsService} from './organization-units.service';
@Controller('admin/organization-units')
export class OrganizationUnitsController {
 constructor(private readonly service:OrganizationUnitsService){}
 @Get() @RequireAdminPermissions('admin.org.units.read') list(){return this.service.list();}
 @Post() @RequireAdminPermissions('admin.org.units.create') create(@Body() dto:CreateOrgUnitDto,@Req() r:AdminAuthenticatedRequest){return this.service.create(dto,r.adminPrincipal!.accountId);}
 @Patch(':id/archive') @RequireAdminPermissions('admin.org.units.archive') archive(@Param('id',ParseUUIDPipe) id:string,@Req() r:AdminAuthenticatedRequest){return this.service.archive(id,r.adminPrincipal!.accountId);}
 @Get(':id/members') @RequireAdminPermissions('admin.org.memberships.read') members(@Param('id',ParseUUIDPipe) id:string){return this.service.members(id);}
 @Post(':id/members') @RequireAdminPermissions('admin.org.memberships.manage') assign(@Param('id',ParseUUIDPipe) id:string,@Body() d:AssignOrgMembershipDto,@Req() r:AdminAuthenticatedRequest){return this.service.assign(id,d.adminAccountId,'MEMBER',r.adminPrincipal!.accountId);}
 @Post(':id/managers') @RequireAdminPermissions('admin.org.memberships.designate_manager') manager(@Param('id',ParseUUIDPipe) id:string,@Body() d:AssignOrgMembershipDto,@Req() r:AdminAuthenticatedRequest){return this.service.assign(id,d.adminAccountId,'MANAGER',r.adminPrincipal!.accountId);}
 @Patch(':id/members/:adminId/remove') @RequireAdminPermissions('admin.org.memberships.manage') remove(@Param('id',ParseUUIDPipe) id:string,@Param('adminId',ParseUUIDPipe) adminId:string,@Req() r:AdminAuthenticatedRequest){return this.service.remove(id,adminId,r.adminPrincipal!.accountId);}
}