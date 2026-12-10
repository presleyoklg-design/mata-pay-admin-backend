import { Body, Controller, Get, HttpCode, HttpStatus, Post, Patch, Req, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { CustomerAuthenticatedRequest } from './customer-authenticated-request';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomerLoginDto } from './dto/customer-login.dto';
import { CustomerConfirmEmailDto } from './dto/customer-confirm-email.dto';
import { CustomerEmailDto } from './dto/customer-email.dto';
import { UpdateCustomerProfileDto } from './dto/update-customer-profile.dto';
import { CustomerRegisterDto } from './dto/customer-register.dto';
import { CustomersService } from './customers.service';
import { SavingsAccountsService } from './savings-accounts.service';
import { OpenSavingsAccountDto } from './dto/open-savings-account.dto';

@Public()
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly savingsAccounts: SavingsAccountsService,
  ) {}

  // Reduce timing differences on public endpoints that must not reveal account existence.
  // This is a minimum response duration, not a guarantee against all timing analysis.
  private async withNeutralResponseTiming<T>(operation: () => Promise<T>): Promise<T> {
    const startedAt = Date.now();
    try {
      return await operation();
    } finally {
      const remaining = 750 - (Date.now() - startedAt);
      if (remaining > 0) {
        await new Promise(resolve => setTimeout(resolve, remaining));
      }
    }
  }

  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  register(@Body() body: CustomerRegisterDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.withNeutralResponseTiming(() => this.customers.register(body, request.ip ?? 'unknown'));
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  resendVerification(@Body() body: CustomerEmailDto) {
    return this.withNeutralResponseTiming(() => this.customers.resendVerification(body.email));
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  confirmEmail(@Body() body: CustomerConfirmEmailDto) {
    return this.customers.confirmEmail(body.email, body.code);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() body: CustomerLoginDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.customers.login(body.email, body.password, request.ip ?? 'unknown');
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
  @Get('me/savings-accounts')
  listOwnSavingsAccounts(@Req() request: CustomerAuthenticatedRequest) {
    return this.savingsAccounts.listForCustomer(request.customerPrincipal!.customerId);
  }

  @UseGuards(CustomerAuthGuard)
  @Post('me/savings-accounts')
  @HttpCode(HttpStatus.CREATED)
  openOwnSavingsAccount(@Body() body: OpenSavingsAccountDto, @Req() request: CustomerAuthenticatedRequest) {
    return this.savingsAccounts.openForCustomer(request.customerPrincipal!.customerId, body.productType);
  }

  @UseGuards(CustomerAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: CustomerAuthenticatedRequest): Promise<void> {
    const principal = request.customerPrincipal!;
    await this.customers.logout(principal.customerId, principal.sessionId);
  }
}
