import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  getHealth(): { status: string; service: string; financialMode: string } {
    return {
      status: 'ok',
      service: 'MATA-PAY ADMIN API',
      financialMode: 'simulation-only',
    };
  }
}
