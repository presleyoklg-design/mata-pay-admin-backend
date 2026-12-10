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

  it('sends customer verification with the configured Brevo template and dynamic params', async () => {
    config.get.mockImplementation((key: string) => ({
      BREVO_API_KEY: 'test-secret-key',
      BREVO_CUSTOMER_VERIFICATION_TEMPLATE_ID: '1',
    })[key]);
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<message-123>' }), { status: 201 }),
    );

    await expect(service.sendCustomerVerificationCode('client@example.com', '123456'))
      .resolves.toBe('<message-123>');

    const request = (global.fetch as jest.Mock).mock.calls[0][1];
    const body = JSON.parse(request.body as string);
    expect(body).toEqual({
      to: [{ email: 'client@example.com' }],
      templateId: 1,
      params: { code: '123456', expires_in: 10 },
    });
  });

  it('fails closed when customer template configuration is missing or invalid', async () => {
    config.get.mockImplementation((key: string) => ({
      BREVO_API_KEY: 'test-secret-key',
      BREVO_CUSTOMER_VERIFICATION_TEMPLATE_ID: 'invalid',
    })[key]);
    global.fetch = jest.fn();
    await expect(service.sendCustomerVerificationCode('client@example.com', '123456'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('sends administrator verification as a separate plain-text message', async () => {
    config.get.mockImplementation((key: string) => ({
      BREVO_API_KEY: 'test-secret-key',
      BREVO_SENDER_EMAIL: 'verified@example.com',
      BREVO_SENDER_NAME: 'MATA-PAY ADMIN',
    })[key]);
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<admin-message-123>' }), { status: 201 }),
    );

    await expect(service.sendVerificationCode('admin@example.com', '123456'))
      .resolves.toBe('<admin-message-123>');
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
