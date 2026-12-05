import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { CashService } from './cash.service';
import { OpenCashRegisterDto } from './dto/open-cash-register.dto';
import { CreateCashOperationDto } from './dto/create-cash-operation.dto';
import { CloseCashRegisterDto } from './dto/close-cash-register.dto';
import { ReverseLedgerEntryDto } from './dto/reverse-ledger-entry.dto';

@Controller('admin/cash')
export class CashController {
  constructor(private readonly cash: CashService) {}

  @Post('registers/open')
  @RequireAdminPermissions('admin.cash.register.open')
  openRegister(@Body() dto: OpenCashRegisterDto, @Req() request: AdminAuthenticatedRequest) {
    return this.cash.openRegister(dto, request.adminPrincipal!.accountId);
  }

  @Post('registers/:id/close')
  @RequireAdminPermissions('admin.cash.register.close')
  closeRegister(@Param('id') id: string, @Body() dto: CloseCashRegisterDto, @Req() request: AdminAuthenticatedRequest) {
    return this.cash.closeRegister(id, dto, request.adminPrincipal!.accountId);
  }

  @Get('registers')
  @RequireAdminPermissions('admin.cash.register.read')
  listRegisters() {
    return this.cash.listRegisters();
  }

  @Post('operations')
  @RequireAdminPermissions('admin.cash.operations.create')
  createOperation(@Body() dto: CreateCashOperationDto, @Req() request: AdminAuthenticatedRequest) {
    return this.cash.createOperation(dto, request.adminPrincipal!.accountId);
  }

  @Post('operations/:id/confirm')
  @RequireAdminPermissions('admin.cash.operations.confirm')
  confirmOperation(@Param('id') id: string, @Req() request: AdminAuthenticatedRequest) {
    return this.cash.confirmOperation(id, request.adminPrincipal!.accountId);
  }

  @Post('operations/:id/reject')
  @RequireAdminPermissions('admin.cash.operations.reject')
  rejectOperation(@Param('id') id: string, @Body('reason') reason: string, @Req() request: AdminAuthenticatedRequest) {
    return this.cash.rejectOperation(id, reason, request.adminPrincipal!.accountId);
  }

  @Get('operations')
  @RequireAdminPermissions('admin.cash.operations.read')
  listOperations(@Req() request: AdminAuthenticatedRequest) {
    return this.cash.listOperations(request.adminPrincipal!.accountId);
  }

  @Post('ledger/:entryId/reverse')
  @RequireAdminPermissions('admin.cash.ledger.reverse')
  reverseLedgerEntry(@Param('entryId') entryId: string, @Body() dto: ReverseLedgerEntryDto, @Req() request: AdminAuthenticatedRequest) {
    return this.cash.reverseLedgerEntry(entryId, dto.reason, request.adminPrincipal!.accountId);
  }

  @Get('accounts/:accountNumber/balance')
  @RequireAdminPermissions('admin.cash.balances.read')
  getBalance(@Param('accountNumber') accountNumber: string) {
    return this.cash.getBalance(accountNumber);
  }
}