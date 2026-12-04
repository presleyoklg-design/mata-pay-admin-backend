import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Body,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { CustomerAdminService } from './customer-admin.service';
import { UpdateCustomerStatusDto } from './dto/update-customer-status.dto';

@Controller('admin/customers')
export class CustomerAdminController {
  constructor(private readonly customers: CustomerAdminService) {}

  private authorize(candidate?: string): void {
    const expected = process.env.CUSTOMER_ADMIN_API_KEY;
    if (!expected || expected.length < 32 || !candidate) {
      throw new UnauthorizedException('Accès administrateur non configuré.');
    }
    const actualHash = createHash('sha256').update(candidate).digest();
    const expectedHash = createHash('sha256').update(expected).digest();
    if (!timingSafeEqual(actualHash, expectedHash)) {
      throw new UnauthorizedException('Clé administrateur invalide.');
    }
  }

  @Get()
  list(@Headers('x-admin-api-key') key?: string) {
    this.authorize(key);
    return this.customers.list();
  }

  @Patch(':id/status')
  updateStatus(
    @Headers('x-admin-api-key') key: string | undefined,
    @Param('id') id: string,
    @Body() body: UpdateCustomerStatusDto,
  ) {
    this.authorize(key);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('Identifiant client invalide.');
    return this.customers.updateStatus(id, body);
  }
}
