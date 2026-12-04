import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SmsAdminController } from './sms-admin.controller';
import { SmsAdminService } from './sms-admin.service';

@Module({
  imports: [AuditModule],
  controllers: [SmsAdminController],
  providers: [SmsAdminService],
})
export class SmsModule {}
