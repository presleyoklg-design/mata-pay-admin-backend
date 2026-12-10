import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccessControlModule } from './modules/access-control/access-control.module';
import { AuthModule } from './modules/auth/auth.module';
import { AdminAccountsModule } from './modules/admin-accounts/admin-accounts.module';
import { AuditModule } from './modules/audit/audit.module';
import { AppController } from './app.controller';
import { APP_GUARD } from '@nestjs/core';
import { AdminAuthGuard } from './modules/auth/admin-auth.guard';
import { AdminPermissionGuard } from './modules/access-control/admin-permission.guard';
import { SecurityIncidentsModule } from './modules/security-incidents/security-incidents.module';
import { CustomersModule } from './modules/customers/customers.module';
import { CashModule } from './modules/cash/cash.module';
import { SuperAdminModule } from './modules/super-admin/super-admin.module';
import { PendingRequestExpiryModule } from './modules/request-expiry/pending-request-expiry.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    AccessControlModule,
    AuthModule,
    AuditModule,
    AdminAccountsModule,
    SecurityIncidentsModule,
    CustomersModule,
    CashModule,
    SuperAdminModule,
    PendingRequestExpiryModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: AdminAuthGuard },
    { provide: APP_GUARD, useClass: AdminPermissionGuard },
  ],
})
export class AppModule {}
