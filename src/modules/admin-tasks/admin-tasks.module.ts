import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminTasksController } from './admin-tasks.controller';
import { AdminTasksService } from './admin-tasks.service';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [AdminTasksController],
  providers: [AdminTasksService],
  exports: [AdminTasksService],
})
export class AdminTasksModule {}
