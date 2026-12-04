import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { PrismaModule } from './database/prisma.module';
import { CustomerAdminModule } from './modules/customer-admin/customer-admin.module';
import { CustomerAuthModule } from './modules/customer-auth/customer-auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    PrismaModule,
    CustomerAuthModule,
    CustomerAdminModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
