import { Body, Controller, Get, HttpCode, HttpStatus, Post, Patch, Req, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { CustomerAuthenticatedRequest } from './customer-authenticated-request';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomerLoginDto } from './dto/customer-login.dto';
import { CustomerConfirmEmailDto } from './dto/customer-confirm-email.dto';
import { CustomerEmailDto } from './dto/customer-email.dto';
import { UpdateCustomerProfileDto } from './dto/update-customer-profile.dto';
import { CustomerRegisterDto } from './dto/customer-register.dto';
import { CustomerPhoneRegisterDto } from './dto/customer-phone-register.dto';
import { CustomerPhoneDto } from './dto/customer-phone.dto';
import { CustomerConfirmPhoneDto } from './dto/customer-confirm-phone.dto';
import { CustomersService } from './customers.service';

@Public()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(@Body() body: CustomerRegisterDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.register(body, request.ip ?? 'unknown');
  }

  @Post('register-phone')
  @HttpCode(HttpStatus.CREATED)
  registerWithPhone(@Body() body: CustomerPhoneRegisterDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.registerWithPhone(body, request.ip ?? 'unknown');
  }

  @Post('resend-phone-verification')
  @HttpCode(HttpStatus.OK)
  resendPhoneVerification(@Body() body: CustomerPhoneDto) {
    return this.customers.resendPhoneVerification(body.phone);
  }

  @Post('verify-phone')
  @HttpCode(HttpStatus.OK)
  confirmPhone(@Body() body: CustomerConfirmPhoneDto) {
    return this.customers.confirmPhone(body.phone, body.code);
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  resendVerification(@Body() body: CustomerEmailDto) {
    return this.customers.resendVerification(body.email);
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  confirmEmail(@Body() body: CustomerConfirmEmailDto) {
    return this.customers.confirmEmail(body.email, body.code);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() body: CustomerLoginDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.login(body.email?.trim() || body.phone || '', body.password, request.ip ?? 'unknown');
  }

  @UseGuards(CustomerAuthGuard)
  @Get('me')
  getOwnProfile(@Req() request: CustomerAuthenticatedRequest) {
    return this.customers.getProfile(request.customerPrincipal!.customerId);
  }

  @UseGuards(CustomerAuthGuard)
  @Patch('me')
  updateOwnProfile(@Body() body: UpdateCustomerProfileDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.updateProfile(request.customerPrincipal!.customerId, body);
  }

  @UseGuards(CustomerAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: CustomerAuthenticatedRequest): Promise<void> {
    const principal = request.customerPrincipal!;
    await this.customers.logout(principal.customerId, principal.sessionId);
  }
}
