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
