import { PrismaService } from './database/prisma.service';
import { AppController } from './app.controller';

describe('AppController', () => {
  let controller: AppController;
  let prisma: { $queryRaw: jest.Mock };

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    controller = new AppController(prisma as unknown as PrismaService);
  });

  it('reports the API and database as ready', async () => {
    await expect(controller.getHealth()).resolves.toEqual({
      status: 'ok',
      service: 'MATA-PAY ADMIN API',
      financialMode: 'simulation-only',
      readiness: 'ready',
      database: 'connected',
    });
  });

  it('reports degraded readiness when PostgreSQL is unavailable', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('database unavailable'));
    await expect(controller.getHealth()).resolves.toEqual({
      status: 'degraded',
      service: 'MATA-PAY ADMIN API',
      financialMode: 'simulation-only',
      readiness: 'not-ready',
      database: 'unavailable',
    });
  });
});
