import { AppController } from './app.controller';

describe('AppController', () => {
  let controller: AppController;

  beforeEach(() => {
    controller = new AppController();
  });

  it('reports liveness without claiming production readiness', () => {
    expect(controller.getHealth()).toEqual({
      status: 'ok',
      readiness: 'not-ready',
      service: 'MATA-PAY ADMIN API',
      database: 'not-connected',
      authentication: 'not-implemented',
      financialMode: 'simulation-only',
    });
  });
});
