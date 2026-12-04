import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { SmsAdminController } from './sms-admin.controller';
import { SmsAdminService } from './sms-admin.service';
import { TextbeeProvider } from './textbee.provider';
import { TextbeeWebhookController } from './textbee-webhook.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [SmsAdminController, TextbeeWebhookController],
  providers: [SmsAdminService, TextbeeProvider],
  exports: [SmsAdminService],
})
export class SmsModule {}
