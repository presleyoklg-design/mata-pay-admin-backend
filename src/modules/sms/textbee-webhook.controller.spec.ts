import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { TextbeeWebhookController } from './textbee-webhook.controller';

describe('TextbeeWebhookController', () => {
  const secret = 'test-webhook-secret-that-is-long-enough';
  let controller: TextbeeWebhookController;
  let receiptCreate: jest.Mock;
  let deliveryUpdateMany: jest.Mock;

  const signedRequest = (payload: Record<string, unknown>) => {
    const rawBody = Buffer.from(JSON.stringify(payload));
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest('hex');
    return {
      request: { rawBody } as any,
      signature: `t=${timestamp},v1=${signature}`,
    };
  };

  beforeEach(() => {
    receiptCreate = jest.fn().mockResolvedValue({});
    deliveryUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      smsWebhookReceipt: { create: receiptCreate },
      smsDeliveryEvent: { updateMany: deliveryUpdateMany },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    const config = {
      get: jest.fn((key: string) => key === 'TEXTBEE_WEBHOOK_SECRET'
        ? secret
        : key === 'TEXTBEE_DEVICE_ID'
          ? 'device-test'
          : undefined),
    };
    controller = new TextbeeWebhookController(
      config as unknown as ConfigService,
      prisma as unknown as PrismaService,
    );
  });

  it('accepts a signed MESSAGE_RECEIVED event without persisting its message body', async () => {
    const payload = {
      smsId: 'sms-1',
      message: 'A private message that must not be stored',
      deviceId: 'device-test',
      webhookSubscriptionId: 'subscription-1',
      webhookEvent: 'MESSAGE_RECEIVED',
      idempotencyKey: 'delivery-1',
      sender: '+242060000000',
      receivedAt: new Date().toISOString(),
    };
    const { request, signature } = signedRequest(payload);

    await expect(controller.receive(request, signature)).resolves.toEqual({ received: true });
    expect(receiptCreate).toHaveBeenCalledWith({
      data: { provider: 'textbee', idempotencyKey: 'delivery-1', eventType: 'MESSAGE_RECEIVED' },
    });
    expect(deliveryUpdateMany).not.toHaveBeenCalled();
    expect(JSON.stringify(receiptCreate.mock.calls)).not.toContain(payload.message);
  });

  it('records delivery status using the batch id and delivery timestamp', async () => {
    const deliveredAt = '2026-12-04T18:00:00.000Z';
    const payload = {
      smsId: 'sms-2',
      message: 'OTP must never be stored',
      deviceId: 'device-test',
      webhookSubscriptionId: 'subscription-1',
      webhookEvent: 'MESSAGE_DELIVERED',
      idempotencyKey: 'delivery-2',
      smsBatchId: 'batch-2',
      status: 'delivered',
      recipient: '+242060000000',
      deliveredAt,
    };
    const { request, signature } = signedRequest(payload);

    await expect(controller.receive(request, signature)).resolves.toEqual({ received: true });
    expect(deliveryUpdateMany).toHaveBeenCalledWith({
      where: {
        provider: 'textbee',
        providerMessageId: 'batch-2',
        status: { in: ['ACCEPTED', 'SENT', 'UNKNOWN_STATE'] },
      },
      data: { status: 'DELIVERED', deliveredAt: new Date(deliveredAt) },
    });
  });

  it('rejects a webhook with an invalid signature', async () => {
    const { request } = signedRequest({
      webhookEvent: 'MESSAGE_SENT',
      idempotencyKey: 'delivery-3',
      deviceId: 'device-test',
    });

    await expect(controller.receive(request, 't=1,v1=invalid')).rejects.toThrow(
      'Horodatage de signature Textbee invalide.',
    );
    expect(receiptCreate).not.toHaveBeenCalled();
  });
});
