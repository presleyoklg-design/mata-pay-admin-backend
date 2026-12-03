import { Body, Controller, Get, Headers, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomerService } from './customer.service';
import { CustomerDepositRequestDto, CustomerLoginDto, CustomerRegisterDto, CustomerVerifyDto, CustomerWithdrawalRequestDto } from './customer-auth.dto';

@Public()
@Controller('customer')
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Public() @Post('register')
  register(@Body() body: CustomerRegisterDto) { return this.customers.register(body); }

  @Public() @Post('verify')
  verify(@Body() body: CustomerVerifyDto) {
    return this.customers.verify(body.verificationId, body.channel, body.code);
  }

  @Public() @Post('login')
  login(@Body() body: CustomerLoginDto) { return this.customers.login(body.identifier, body.password); }

  @UseGuards(CustomerAuthGuard) @Get('me')
  me(@Req() req: any) { return this.customers.getOwnProfile(req.customerPrincipal.customerAccountId); }

  @UseGuards(CustomerAuthGuard) @Post('logout')
  logout(@Req() req: any) { return this.customers.logout(req.customerPrincipal.sessionId); }

  @UseGuards(CustomerAuthGuard) @Post('requests/deposits')
  deposit(@Req() req: any, @Body() body: CustomerDepositRequestDto, @Headers('idempotency-key') key: string) {
    return this.customers.createDeposit(req.customerPrincipal.customerAccountId, body, key);
  }

  @UseGuards(CustomerAuthGuard) @Post('requests/monthly-withdrawals')
  withdrawal(@Req() req: any, @Body() body: CustomerWithdrawalRequestDto, @Headers('idempotency-key') key: string) {
    return this.customers.createWithdrawal(req.customerPrincipal.customerAccountId, body, key);
  }

  @UseGuards(CustomerAuthGuard) @Get('requests')
  requests(@Req() req: any) { return this.customers.listRequests(req.customerPrincipal.customerAccountId); }

  @UseGuards(CustomerAuthGuard) @Get('savings')
  savings(@Req() req: any) { return this.customers.listSavingsAccounts(req.customerPrincipal.customerAccountId); }

  @UseGuards(CustomerAuthGuard) @Get('requests/:reference/receipt')
  receipt(@Req() req: any, @Param('reference') reference: string) {
    return this.customers.getDepositReceipt(req.customerPrincipal.customerAccountId, reference);
  }
}
