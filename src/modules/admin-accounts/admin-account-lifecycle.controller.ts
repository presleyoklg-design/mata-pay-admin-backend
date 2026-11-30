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
import { AdminAccountLifecycleRequestStatus } from '@prisma/client';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAccountLifecycleService } from './admin-account-lifecycle.service';
import { CreateAccountLifecycleRequestDto } from './create-account-lifecycle-request.dto';
import { RejectAccountLifecycleRequestDto } from './reject-account-lifecycle-request.dto';

@Controller('admin/accounts/lifecycle')
export class AdminAccountLifecycleController {
  constructor(private readonly lifecycle: AdminAccountLifecycleService) {}

  @Get()
  @RequireAdminPermissions('admin.accounts.lifecycle.read')
  list(
    @Query('status', new ParseEnumPipe(AdminAccountLifecycleRequestStatus, { optional: true }))
    status: AdminAccountLifecycleRequestStatus | undefined,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.lifecycle.list(request.adminPrincipal!.accountId, status);
  }

  @Post()
  @RequireAdminPermissions('admin.accounts.lifecycle.request')
  create(
    @Body() dto: CreateAccountLifecycleRequestDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.lifecycle.create(dto, request.adminPrincipal!);
  }

  @Post(':id/approve')
  @RequireAdminPermissions('admin.accounts.lifecycle.approve')
  approve(@Param('id') id: string, @Req() request: AdminAuthenticatedRequest) {
    return this.lifecycle.approve(id, request.adminPrincipal!);
  }

  @Post(':id/reject')
  @RequireAdminPermissions('admin.accounts.lifecycle.approve')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectAccountLifecycleRequestDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.lifecycle.reject(id, dto.reason, request.adminPrincipal!);
  }

  @Post(':id/cancel')
  @RequireAdminPermissions('admin.accounts.lifecycle.cancel')
  cancel(@Param('id') id: string, @Req() request: AdminAuthenticatedRequest) {
    return this.lifecycle.cancel(id, request.adminPrincipal!);
  }
}
