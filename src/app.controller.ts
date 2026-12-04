import { Controller, Get } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  async getHealth(): Promise<{
    status: string;
    service: string;
    financialMode: string;
    readiness: string;
    database: string;
  }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        service: 'MATA-PAY ADMIN API',
        financialMode: 'simulation-only',
        readiness: 'ready',
        database: 'connected',
      };
    } catch {
      return {
        status: 'degraded',
        service: 'MATA-PAY ADMIN API',
        financialMode: 'simulation-only',
        readiness: 'not-ready',
        database: 'unavailable',
      };
    }
  }
}
