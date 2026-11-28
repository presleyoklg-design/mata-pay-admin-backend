import { AppController } from './app.controller';

describe('AppController', () => {
  let controller: AppController;

  beforeEach(() => {
    controller = new AppController();
  });

  it('returns the API health status', () => {
    expect(controller.getHealth()).toEqual({
      status: 'ok',
      service: 'MATA-PAY ADMIN API',
      financialMode: 'simulation-only',
    });
  });
});
