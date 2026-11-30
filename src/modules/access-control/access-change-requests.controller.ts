import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { AccessChangeKind, AccessChangeRequestStatus } from '@prisma/client';
import {
  AdminAuthenticatedRequest,
} from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from './require-admin-permissions.decorator';
import { AccessChangeRequestsService } from './access-change-requests.service';
import { CreateAccessChangeRequestDto } from './create-access-change-request.dto';
import { RejectAccessChangeRequestDto } from './reject-access-change-request.dto';

@Controller('admin/access-control/requests')
export class AccessChangeRequestsController {
  constructor(private readonly requests: AccessChangeRequestsService) {}

  @Get()
  @RequireAdminPermissions('admin.access.requests.read')
  list(
    @Query('status', new ParseEnumPipe(AccessChangeRequestStatus, { optional: true }))
    status: AccessChangeRequestStatus | undefined,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.list(request.adminPrincipal!.accountId, status);
  }

  @Post('roles/assign')
  @RequireAdminPermissions('admin.roles.assign')
  requestRoleAssignment(
    @Body() dto: CreateAccessChangeRequestDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.create(
      AccessChangeKind.ROLE_ASSIGN,
      dto,
      request.adminPrincipal!,
    );
  }

  @Post('roles/revoke')
  @RequireAdminPermissions('admin.roles.revoke')
  requestRoleRevocation(
    @Body() dto: CreateAccessChangeRequestDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.create(
      AccessChangeKind.ROLE_REVOKE,
      dto,
      request.adminPrincipal!,
    );
  }

  @Post('permissions/assign')
  @RequireAdminPermissions('admin.permissions.assign')
  requestPermissionAssignment(
    @Body() dto: CreateAccessChangeRequestDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.create(
      AccessChangeKind.PERMISSION_ASSIGN,
      dto,
      request.adminPrincipal!,
    );
  }

  @Post('permissions/revoke')
  @RequireAdminPermissions('admin.permissions.revoke')
  requestPermissionRevocation(
    @Body() dto: CreateAccessChangeRequestDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.create(
      AccessChangeKind.PERMISSION_REVOKE,
      dto,
      request.adminPrincipal!,
    );
  }

  @Post(':id/approve')
  @RequireAdminPermissions('admin.access.requests.approve')
  approve(
    @Param('id') id: string,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.approve(id, request.adminPrincipal!);
  }

  @Post(':id/reject')
  @RequireAdminPermissions('admin.access.requests.approve')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectAccessChangeRequestDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.reject(id, dto.reason, request.adminPrincipal!);
  }

  @Post(':id/cancel')
  @RequireAdminPermissions('admin.access.requests.cancel')
  cancel(
    @Param('id') id: string,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.requests.cancel(id, request.adminPrincipal!);
  }
}
