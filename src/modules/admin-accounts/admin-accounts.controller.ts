import { Controller, Get, Req } from '@nestjs/common';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAccountsService } from './admin-accounts.service';

@Controller('admin/accounts')
export class AdminAccountsController {
  constructor(private readonly accounts: AdminAccountsService) {}

  @Get()
  @RequireAdminPermissions('admin.accounts.read')
  listAccounts() {
    return this.accounts.listAccounts();
  }

  @Get('me')
  @RequireAdminPermissions('admin.profile.read')
  getOwnProfile(@Req() request: AdminAuthenticatedRequest) {
    // The principal is attached only by AdminAuthGuard after DB session validation.
    return this.accounts.getOwnProfile(request.adminPrincipal!.accountId);
  }
}
