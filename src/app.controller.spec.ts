import { PrismaService } from './database/prisma.service';
import { AppController } from './app.controller';

describe('AppController', () => {
  let controller: AppController;
  let prisma: { $queryRaw: jest.Mock };

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn() };
    controller = new AppController(prisma as unknown as PrismaService);
  });

  it('reports ready when PostgreSQL responds to the health query', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    await expect(controller.getHealth()).resolves.toEqual({
      status: 'ok',
      readiness: 'ready',
      service: 'MATA-PAY ADMIN API',
      database: 'connected',
      authentication: 'implemented',
      financialMode: 'simulation-only',
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('keeps liveness but reports not-ready when PostgreSQL is unavailable', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('private database error'));

    await expect(controller.getHealth()).resolves.toEqual({
      status: 'ok',
      readiness: 'not-ready',
      service: 'MATA-PAY ADMIN API',
      database: 'unavailable',
      authentication: 'implemented',
      financialMode: 'simulation-only',
    });
  });
});
