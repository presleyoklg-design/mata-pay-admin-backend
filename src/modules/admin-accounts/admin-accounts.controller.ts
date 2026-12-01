import { Body, Controller, Get, HttpCode, HttpStatus, NotImplementedException, Post, Req } from '@nestjs/common';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAccountsService } from './admin-accounts.service';
import { EmailVerificationService } from './email-verification.service';
import { RequestEmailVerificationDto } from './dto/request-email-verification.dto';
import { ConfirmEmailVerificationDto } from './dto/confirm-email-verification.dto';

@Controller('admin/accounts')
export class AdminAccountsController {
  constructor(
    private readonly accounts: AdminAccountsService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  @Get()
  @RequireAdminPermissions('admin.accounts.read')
  listAccounts(): never {
    // Global account listing is deliberately disabled until organization scopes
    // and case-based authorization are implemented.
    throw new NotImplementedException(
      'Le répertoire global est désactivé jusqu’à la mise en place des périmètres organisationnels.',
    );
  }

  @Post('me/email/request-verification')
  @HttpCode(HttpStatus.OK)
  @RequireAdminPermissions('admin.profile.read')
  requestOwnEmailVerification(
    @Body() body: RequestEmailVerificationDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.emailVerification.request(request.adminPrincipal!.accountId, body.email);
  }

  @Post('me/email/confirm')
  @HttpCode(HttpStatus.OK)
  @RequireAdminPermissions('admin.profile.read')
  confirmOwnEmailVerification(
    @Body() body: ConfirmEmailVerificationDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.emailVerification.confirm(request.adminPrincipal!.accountId, body.code);
  }

  @Get('me')
  @RequireAdminPermissions('admin.profile.read')
  getOwnProfile(@Req() request: AdminAuthenticatedRequest) {
    // The principal is attached only by AdminAuthGuard after DB session validation.
    return this.accounts.getOwnProfile(request.adminPrincipal!.accountId);
  }
}
