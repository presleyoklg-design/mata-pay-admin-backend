import { Controller, Get, NotImplementedException, Req } from '@nestjs/common';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAccountsService } from './admin-accounts.service';

@Controller('admin/accounts')
export class AdminAccountsController {
  constructor(private readonly accounts: AdminAccountsService) {}

  @Get()
  @RequireAdminPermissions('admin.accounts.read')
  listAccounts(): never {
    // Global account listing is deliberately disabled until organization scopes
    // and case-based authorization are implemented.
    throw new NotImplementedException(
      'Le répertoire global est désactivé jusqu’à la mise en place des périmètres organisationnels.',
    );
  }

  @Get('me')
  @RequireAdminPermissions('admin.profile.read')
  getOwnProfile(@Req() request: AdminAuthenticatedRequest) {
    // The principal is attached only by AdminAuthGuard after DB session validation.
    return this.accounts.getOwnProfile(request.adminPrincipal!.accountId);
  }
}
