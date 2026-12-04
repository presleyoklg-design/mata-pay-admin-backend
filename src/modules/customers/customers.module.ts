import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../../database/prisma.module';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [PrismaModule, ConfigModule],
  controllers: [CustomersController],
  providers: [CustomersService, CustomerAuthGuard],
  exports: [CustomersService],
})
export class CustomersModule {}
