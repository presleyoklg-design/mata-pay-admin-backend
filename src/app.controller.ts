import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  getHealth(): {
    status: string;
    readiness: string;
    service: string;
    database: string;
    authentication: string;
    financialMode: string;
  } {
    return {
      status: 'ok',
      readiness: 'not-ready',
      service: 'MATA-PAY ADMIN API',
      database: 'not-connected',
      authentication: 'not-implemented',
      financialMode: 'simulation-only',
    };
  }
}
