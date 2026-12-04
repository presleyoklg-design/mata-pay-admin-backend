import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { Public } from '../../common/decorators/public.decorator';

type TextbeeWebhookEvent = {
  webhookEvent?: unknown;
  idempotencyKey?: unknown;
  smsBatchId?: unknown;
  deviceId?: unknown;
  sentAt?: unknown;
  deliveredAt?: unknown;
  failedAt?: unknown;
  errorCode?: unknown;
  errorName?: unknown;
};

@Controller('webhooks/textbee')
export class TextbeeWebhookController {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-textbee-signature') signature?: string,
  ) {
    const secret = this.config.get<string>('TEXTBEE_WEBHOOK_SECRET')?.trim() || '';
    const rawBody = request.rawBody;
    if (secret.length < 20 || !rawBody || !signature) {
      throw new UnauthorizedException('Signature Textbee absente ou configuration incomplète.');
    }

    const parts = Object.fromEntries(
      signature.split(',').map((part) => {
        const separator = part.indexOf('=');
        return separator < 0
          ? [part.trim(), '']
          : [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
      }),
    );
    const timestamp = Number(parts.t);
    if (!Number.isSafeInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) {
      throw new UnauthorizedException('Horodatage de signature Textbee invalide.');
    }

    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();
    const supplied = Buffer.from(parts.v1 || '', 'hex');
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
      throw new UnauthorizedException('Signature Textbee invalide.');
    }

    let event: TextbeeWebhookEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8')) as TextbeeWebhookEvent;
    } catch {
      throw new BadRequestException('Corps du webhook invalide.');
    }

    if (
      typeof event.webhookEvent !== 'string' ||
      typeof event.idempotencyKey !== 'string' ||
      event.idempotencyKey.length < 1 ||
      event.idempotencyKey.length > 200 ||
      (event.smsBatchId !== undefined && typeof event.smsBatchId !== 'string') ||
      (event.deviceId !== undefined && typeof event.deviceId !== 'string')
    ) {
      throw new BadRequestException('Événement Textbee incomplet ou invalide.');
    }

    const eventType = event.webhookEvent;
    const idempotencyKey = event.idempotencyKey;
    const allowedDeviceId = this.config.get<string>('TEXTBEE_DEVICE_ID')?.trim();
    if (allowedDeviceId && event.deviceId !== allowedDeviceId) {
      throw new UnauthorizedException('Appareil Textbee non autorisé.');
    }

    const statusByEvent: Record<string, string> = {
      MESSAGE_SENT: 'SENT',
      MESSAGE_DELIVERED: 'DELIVERED',
      MESSAGE_FAILED: 'FAILED',
      UNKNOWN_STATE: 'UNKNOWN_STATE',
    };
    const nextStatus = statusByEvent[eventType];
    if (!nextStatus) return { received: true, ignored: true };

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.smsWebhookReceipt.create({
          data: {
            provider: 'textbee',
            idempotencyKey,
            eventType,
          },
        });

        if (typeof event.smsBatchId === 'string' && event.smsBatchId.length > 0) {
          // Textbee does not guarantee event order. UNKNOWN_STATE is provisional:
          // a later confirmed DELIVERED or FAILED event may replace it.
          // SENT never replaces UNKNOWN_STATE or a final state.
          const allowedPreviousStates = nextStatus === 'DELIVERED' || nextStatus === 'FAILED'
            ? ['ACCEPTED', 'SENT', 'UNKNOWN_STATE']
            : nextStatus === 'SENT'
              ? ['ACCEPTED']
              : ['ACCEPTED', 'SENT'];

          const deliveredAt = typeof event.deliveredAt === 'string'
            ? new Date(event.deliveredAt)
            : new Date();
          const safeErrorCode = typeof event.errorName === 'string'
            ? event.errorName.slice(0, 80)
            : typeof event.errorCode === 'string'
              ? `TEXTBEE_${event.errorCode.slice(0, 60)}`
              : 'TEXTBEE_MESSAGE_FAILED';

          await tx.smsDeliveryEvent.updateMany({
            where: {
              provider: 'textbee',
              providerMessageId: event.smsBatchId,
              status: { in: allowedPreviousStates },
            },
            data: {
              status: nextStatus,
              ...(nextStatus === 'DELIVERED'
                ? { deliveredAt: Number.isNaN(deliveredAt.getTime()) ? new Date() : deliveredAt }
                : {}),
              ...(nextStatus === 'FAILED' ? { errorCode: safeErrorCode } : {}),
            },
          });
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return { received: true, duplicate: true };
      }
      throw error;
    }

    // The event message can contain an OTP. It is deliberately never stored or logged.
    return { received: true };
  }
}
