import { Body, Controller, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { AcceptAdminInvitationDto } from './dto/accept-admin-invitation.dto';
import { CreateAdminInvitationDto } from './dto/create-admin-invitation.dto';
import { AdminInvitationsService } from './admin-invitations.service';

@Controller('admin/invitations')
export class AdminInvitationsController {
  constructor(private readonly invitations: AdminInvitationsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireAdminPermissions('admin.invitations.create', 'admin.roles.assign')
  create(@Body() body: CreateAdminInvitationDto, @Req() request: AdminAuthenticatedRequest) {
    return this.invitations.create(body.email, body.roleCode, request.adminPrincipal!);
  }

  @Public()
  @Post('accept')
  @HttpCode(HttpStatus.CREATED)
  accept(@Body() body: AcceptAdminInvitationDto) {
    return this.invitations.accept(body);
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @RequireAdminPermissions('admin.invitations.revoke')
  revoke(@Param('id') id: string, @Req() request: AdminAuthenticatedRequest) {
    return this.invitations.revoke(id, request.adminPrincipal!);
  }
}
