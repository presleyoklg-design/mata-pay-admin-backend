import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccessControlModule } from './modules/access-control/access-control.module';
import { AppController } from './app.controller';
import { APP_GUARD } from '@nestjs/core';
import { AdminAuthGuard } from './modules/auth/admin-auth.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    AccessControlModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: AdminAuthGuard }],
})
export class AppModule {}
