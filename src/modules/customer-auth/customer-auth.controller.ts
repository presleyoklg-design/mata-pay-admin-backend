import { Body, Controller, Get, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { CustomerAuthService } from './customer-auth.service';
import { LoginCustomerDto } from './dto/login-customer.dto';
import { RegisterCustomerDto } from './dto/register-customer.dto';

@Controller('customers/auth')
export class CustomerAuthController {
  constructor(private readonly auth: CustomerAuthService) {}

  @Post('register')
  register(@Body() body: RegisterCustomerDto) {
    return this.auth.register(body);
  }

  @Post('login')
  login(@Body() body: LoginCustomerDto) {
    return this.auth.login(body);
  }

  @Get('me')
  async me(@Headers('authorization') authorization?: string) {
    const token = this.extractToken(authorization);
    const customer = await this.auth.authenticate(token);
    return {
      account: {
        id: customer.id,
        fullName: customer.fullName,
        phone: customer.phone,
        email: customer.email,
        status: customer.status,
      },
    };
  }

  @Post('logout')
  logout(@Headers('authorization') authorization?: string) {
    return this.auth.logout(this.extractToken(authorization));
  }

  private extractToken(header?: string): string {
    const match = header?.match(/^Bearer\s+(.+)$/i);
    if (!match) throw new UnauthorizedException('Jeton Bearer manquant.');
    return match[1];
  }
}
