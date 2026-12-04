import { Module } from '@nestjs/common';
import { SmsAdminController } from './sms-admin.controller';
import { SmsAdminService } from './sms-admin.service';

@Module({
  controllers: [SmsAdminController],
  providers: [SmsAdminService],
})
export class SmsModule {}
