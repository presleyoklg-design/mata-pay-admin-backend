import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { CustomerAuthenticatedRequest } from './customer-authenticated-principal';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomersService } from './customers.service';
import { RegisterCustomerDto } from './dto/register-customer.dto';
import { CustomerLoginDto } from './dto/customer-login.dto';
import { VerifyCustomerEmailDto } from './dto/verify-customer-email.dto';
import { ResendCustomerVerificationDto } from './dto/resend-customer-verification.dto';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(@Body() body: RegisterCustomerDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.register(body, request.ip ?? 'unknown');
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  verifyEmail(@Body() body: VerifyCustomerEmailDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.verifyEmail(body.email, body.code, request.ip ?? 'unknown');
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  resendVerification(@Body() body: ResendCustomerVerificationDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.resendVerification(body.email, request.ip ?? 'unknown');
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() body: CustomerLoginDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.login(body.email, body.password, request.ip ?? 'unknown');
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me')
  me(@Req() request: CustomerAuthenticatedRequest) {
    return this.customers.getProfile(request.customerPrincipal!.customerId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: CustomerAuthenticatedRequest): Promise<void> {
    await this.customers.logout(request.customerPrincipal!.sessionId);
  }
}
