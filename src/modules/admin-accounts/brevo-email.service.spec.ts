import { ServiceUnavailableException } from '@nestjs/common';
import { BrevoEmailService } from './brevo-email.service';

describe('BrevoEmailService', () => {
  const config = { get: jest.fn() };
  const service = new BrevoEmailService(config as never);
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('sends a transactional email and returns the provider message id', async () => {
    config.get.mockImplementation((key: string) => ({
      BREVO_API_KEY: 'test-secret-key',
      BREVO_SENDER_EMAIL: 'verified@example.com',
      BREVO_SENDER_NAME: 'MATA-PAY ADMIN',
    })[key]);
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<message-123>' }), { status: 201 }),
    );

    await expect(service.sendVerificationCode('admin@example.com', '123456'))
      .resolves.toBe('<message-123>');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'api-key': 'test-secret-key' }),
        body: expect.stringContaining('123456'),
      }),
    );
  });

  it('fails closed when provider credentials are missing', async () => {
    config.get.mockReturnValue(undefined);
    await expect(service.sendVerificationCode('admin@example.com', '123456'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('does not treat a rejected provider request as accepted', async () => {
    config.get.mockImplementation((key: string) => ({
      BREVO_API_KEY: 'test-secret-key',
      BREVO_SENDER_EMAIL: 'verified@example.com',
    })[key]);
    global.fetch = jest.fn().mockResolvedValue(new Response('', { status: 401 }));

    await expect(service.sendVerificationCode('admin@example.com', '123456'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
