import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { CustomerController } from './customer.controller';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomerService } from './customer.service';

@Module({
  imports: [PrismaModule],
  controllers: [CustomerController],
  providers: [CustomerService, CustomerAuthGuard],
  exports: [CustomerService],
})
export class CustomerModule {}
