import { Controller, Get } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';
import { Public } from './common/decorators/public.decorator';

type HealthStatus = {
  status: 'ok';
  readiness: 'ready' | 'not-ready';
  service: string;
  database: 'connected' | 'unavailable';
  authentication: 'implemented';
  financialMode: 'simulation-only';
};

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('health')
  async getHealth(): Promise<HealthStatus> {
    let database: HealthStatus['database'] = 'unavailable';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'connected';
    } catch {
      // Do not expose connection strings, credentials, or driver errors.
      database = 'unavailable';
    }

    return {
      // Liveness: the API process is running.
      status: 'ok',
      // Readiness: a database connection is required for this API.
      readiness: database === 'connected' ? 'ready' : 'not-ready',
      service: 'MATA-PAY ADMIN API',
      database,
      authentication: 'implemented',
      financialMode: 'simulation-only',
    };
  }
}
