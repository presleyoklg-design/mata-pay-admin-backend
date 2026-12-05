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
import { AdminTasksModule } from './modules/admin-tasks/admin-tasks.module';
import { AdminAnalyticsModule } from './modules/admin-analytics/admin-analytics.module';
import { OrganizationUnitsModule } from './modules/organization-units/organization-units.module';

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
    AdminTasksModule,
    AdminAnalyticsModule,
    OrganizationUnitsModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: AdminAuthGuard },
    { provide: APP_GUARD, useClass: AdminPermissionGuard },
  ],
})
export class AppModule {}
