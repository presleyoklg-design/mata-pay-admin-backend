import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
  Body,
} from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { AdminAuthenticatedRequest } from './admin-authenticated-principal';
import { AdminLoginDto } from './login.dto';
import { AuthService } from './auth.service';
import { AllowUnenrolledMfa } from './allow-unenrolled-mfa.decorator';
import { AdminMfaConfirmDto, AdminMfaLoginDto } from './mfa.dto';

function requestIp(request: AdminAuthenticatedRequest): string {
  return request.ip ?? 'unknown';
}

@Controller('admin/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() body: AdminLoginDto, @Req() request: AdminAuthenticatedRequest) {
    return this.authService.login(
      body.professionalIdentifier,
      body.password,
      requestIp(request),
    );
  }

  @Public()
  @Post('verify-2fa')
  @HttpCode(HttpStatus.OK)
  verifyTwoFactor(
    @Body() body: AdminMfaLoginDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.authService.completeMfaLogin(
      body.challengeToken,
      body.code,
      requestIp(request),
    );
  }

  @AllowUnenrolledMfa()
  @Post('mfa/enroll')
  @HttpCode(HttpStatus.OK)
  beginMfaEnrollment(@Req() request: AdminAuthenticatedRequest) {
    return this.authService.beginMfaEnrollment(request.adminPrincipal!.accountId);
  }

  @AllowUnenrolledMfa()
  @Post('mfa/confirm')
  @HttpCode(HttpStatus.OK)
  confirmMfaEnrollment(
    @Body() body: AdminMfaConfirmDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.authService.confirmMfaEnrollment(
      request.adminPrincipal!.accountId,
      body.code,
      requestIp(request),
    );
  }

  @AllowUnenrolledMfa()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: AdminAuthenticatedRequest): Promise<void> {
    const principal = request.adminPrincipal;
    if (!principal?.sessionId) {
      throw new UnauthorizedException('Session administrateur invalide.');
    }
    await this.authService.revokeSession(principal.sessionId, principal.accountId);
  }
}
