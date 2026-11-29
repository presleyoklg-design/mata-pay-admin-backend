import { Body, Controller, Get, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomerService } from './customer.service';
import { CustomerDepositRequestDto, CustomerLoginDto, CustomerRegisterDto, CustomerVerifyDto, CustomerWithdrawalRequestDto } from './customer-auth.dto';

@Controller('customer')
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Public() @Post('register')
  register(@Body() body: CustomerRegisterDto) { return this.customers.register(body); }

  @Public() @Post('verify')
  verify(@Body() body: CustomerVerifyDto, @Headers('x-customer-id') customerId: string) {
    if (!customerId) throw new Error('Identifiant client manquant.');
    return this.customers.verify(customerId, body.channel, body.code);
  }

  @Public() @Post('login')
  login(@Body() body: CustomerLoginDto) { return this.customers.login(body.identifier, body.password); }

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
}
