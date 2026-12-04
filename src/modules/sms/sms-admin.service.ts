import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { TextbeeProvider } from './textbee.provider';

@Injectable()
export class SmsAdminService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly textbee: TextbeeProvider,
  ) {}

  private maskRecipient(phone: string): string {
    return phone.length >= 8 ? `${phone.slice(0, 4)}••••${phone.slice(-3)}` : '••••';
  }

  async getStatus() {
    const provider = this.config.get<string>('SMS_PROVIDER')?.trim() || 'textbee';
    const modeSetting = this.config.get<string>('SMS_MODE') || 'test';
    const liveMode = modeSetting === 'live';
    const textbeeStatus = provider.toLowerCase() === 'textbee'
      ? await this.textbee.checkConnection()
      : null;
    const configured = provider.toLowerCase() === 'textbee'
      ? Boolean(textbeeStatus?.configured)
      : false;
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [acceptedThisMonth, sentThisMonth, failedThisMonth, openAlerts, lastEvent] =
      await Promise.all([
        this.prisma.smsDeliveryEvent.count({
          where: { createdAt: { gte: monthStart }, status: 'ACCEPTED' },
        }),
        this.prisma.smsDeliveryEvent.count({
          where: { createdAt: { gte: monthStart }, status: { in: ['SENT', 'DELIVERED'] } },
        }),
        this.prisma.smsDeliveryEvent.count({
          where: { createdAt: { gte: monthStart }, status: 'FAILED' },
        }),
        this.prisma.smsOperationalAlert.count({ where: { status: 'OPEN' } }),
        this.prisma.smsDeliveryEvent.findFirst({
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
      ]);

    const deviceReady = Boolean(textbeeStatus?.deviceReady);
    return {
      channel: 'SMS',
      configured,
      provider,
      mode: !configured
        ? 'NOT_CONFIGURED'
        : !textbeeStatus?.connected
          ? 'PROVIDER_UNAVAILABLE'
          : !deviceReady
            ? 'DEVICE_NOT_READY'
            : liveMode
              ? 'LIVE_READY'
              : 'TEST_CONFIGURED',
      balance: null,
      monthlyQuota: null,
      acceptedThisMonth,
      sentThisMonth,
      failedThisMonth,
      openAlerts,
      lastEventAt: lastEvent?.createdAt ?? null,
      lastProviderCheckAt: textbeeStatus?.checkedAt ?? null,
      providerAccountSentAllTime: textbeeStatus?.accountTotals?.sentAllTime ?? null,
      deviceReady,
      device: textbeeStatus?.device ?? null,
      providerConnection: textbeeStatus
        ? {
            connected: textbeeStatus.connected,
            reason: textbeeStatus.reason,
          }
        : null,
      failoverConfigured: false,
      message: !configured
        ? 'Configurez TEXTBEE_API_KEY et TEXTBEE_DEVICE_ID dans les variables privées du serveur.'
        : !textbeeStatus?.connected
          ? 'Textbee ne répond pas ou les identifiants API sont invalides. Vérifiez la configuration côté serveur.'
          : !deviceReady
            ? 'Le téléphone Android Textbee est absent, désactivé ou son dernier signal de présence est trop ancien. Vérifiez son état dans Textbee.'
            : liveMode
              ? 'Passerelle Textbee prête. Les envois réels sont activés par SMS_MODE=live.'
              : 'Passerelle Textbee vérifiée. En mode test, seuls les numéros autorisés dans TEXTBEE_TEST_RECIPIENTS peuvent recevoir un SMS réel.',
      security: {
        otpCodesVisible: false,
        apiSecretsExposed: false,
        adminCanReadDeliveryContent: false,
      },
    };
  }

  async assertReadyToSend(recipient: string): Promise<void> {
    const mode = this.config.get<string>('SMS_MODE') || 'test';
    if (mode !== 'live') {
      const testRecipients = (this.config.get<string>('TEXTBEE_TEST_RECIPIENTS') || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      if (mode !== 'test' || !testRecipients.includes(recipient)) {
        throw new ServiceUnavailableException('SMS_TEST_RECIPIENT_NOT_ALLOWED');
      }
    }
    const health = await this.textbee.checkConnection();
    if (!health.configured || !health.connected || !health.deviceReady) {
      throw new ServiceUnavailableException('TEXTBEE_DEVICE_NOT_READY');
    }
  }

  /**
   * Internal integration point for customer phone verification.
   * The caller must generate and verify the OTP; this method never stores it.
   */
  async sendVerificationCode(recipient: string, code: string, expiresInMinutes = 5) {
    if (!/^\d{6}$/.test(code)) {
      throw new Error('OTP_MUST_BE_SIX_DIGITS');
    }
    const message = `MATA-PAY : votre code de vérification est ${code}. Il expire dans ${expiresInMinutes} minutes. Ne le partagez avec personne.`;
    try {
      const result = await this.textbee.sendSms(recipient, message);
      await this.prisma.smsDeliveryEvent.create({
        data: {
          provider: 'textbee',
          providerMessageId: result.batchId,
          recipientMasked: this.maskRecipient(recipient),
          status: 'ACCEPTED',
        },
      });
      return { accepted: true, provider: 'textbee', batchId: result.batchId };
    } catch (error) {
      await this.prisma.smsDeliveryEvent.create({
        data: {
          provider: 'textbee',
          recipientMasked: this.maskRecipient(recipient),
          status: 'FAILED',
          errorCode: error instanceof ServiceUnavailableException
            ? error.message.slice(0, 80)
            : 'SMS_SEND_FAILED',
        },
      });
      throw error;
    }
  }

  async listEvents(limit = 50) {
    const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 50;
    return this.prisma.smsDeliveryEvent.findMany({
      take: safeLimit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        provider: true,
        status: true,
        recipientMasked: true,
        providerMessageId: true,
        errorCode: true,
        createdAt: true,
        deliveredAt: true,
      },
    });
  }

  async listAlerts() {
    return this.prisma.smsOperationalAlert.findMany({
      take: 100,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        code: true,
        severity: true,
        message: true,
        status: true,
        createdAt: true,
        acknowledgedAt: true,
        acknowledgedByAccountId: true,
      },
    });
  }

  async acknowledgeAlert(id: string, accountId: string) {
    const alert = await this.prisma.smsOperationalAlert.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!alert) throw new NotFoundException('Alerte SMS introuvable.');
    if (alert.status !== 'OPEN') return { id, status: alert.status };

    return this.prisma.smsOperationalAlert.update({
      where: { id },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
        acknowledgedByAccountId: accountId,
      },
      select: { id: true, status: true, acknowledgedAt: true },
    });
  }
}
