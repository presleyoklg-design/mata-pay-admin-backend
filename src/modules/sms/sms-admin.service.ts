import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SmsAdminService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async getStatus() {
    const provider = this.config.get<string>('SMS_PROVIDER')?.trim() || '';
    const apiKey = this.config.get<string>('SMS_API_KEY')?.trim() || '';
    const sender = this.config.get<string>('SMS_SENDER_ID')?.trim() || '';
    const configured = Boolean(provider && apiKey && sender);
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [sentThisMonth, failedThisMonth, openAlerts, lastEvent] =
      await Promise.all([
        this.prisma.smsDeliveryEvent.count({
          where: { createdAt: { gte: monthStart }, status: 'DELIVERED' },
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

    return {
      channel: 'SMS',
      configured,
      provider: provider || null,
      senderId: sender || null,
      mode: configured ? 'PROVIDER_CONFIGURED_NOT_CONNECTED' : 'NOT_CONFIGURED',
      balance: null,
      monthlyQuota: null,
      sentThisMonth,
      failedThisMonth,
      openAlerts,
      lastEventAt: lastEvent?.createdAt ?? null,
      lastProviderCheckAt: null,
      failoverConfigured: false,
      message: configured
        ? 'Les paramètres sont présents, mais aucun adaptateur fournisseur ni contrôle de solde n’est encore activé.'
        : 'Aucun fournisseur SMS n’est configuré. Aucun SMS réel ne peut être envoyé.',
      security: {
        otpCodesVisible: false,
        apiSecretsExposed: false,
        adminCanReadDeliveryContent: false,
      },
    };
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
