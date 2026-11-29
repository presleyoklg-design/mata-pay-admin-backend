import { Module } from '@nestjs/common';
import { AccessControlService } from './access-control.service';
import { AdminAccessControlController } from './admin-access-control.controller';

@Module({
  controllers: [AdminAccessControlController],
  providers: [AccessControlService],
  exports: [AccessControlService],
})
export class AccessControlModule {}
