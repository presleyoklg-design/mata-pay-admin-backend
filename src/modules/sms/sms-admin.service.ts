import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SmsAdminService {
  constructor(private readonly config: ConfigService) {}

  getStatus() {
    const provider = this.config.get<string>('SMS_PROVIDER')?.trim() || '';
    const apiKey = this.config.get<string>('SMS_API_KEY')?.trim() || '';
    const sender = this.config.get<string>('SMS_SENDER_ID')?.trim() || '';
    const configured = Boolean(provider && apiKey && sender);

    return {
      channel: 'SMS',
      configured,
      provider: provider || null,
      senderId: sender || null,
      mode: configured ? 'PROVIDER_CONFIGURED' : 'NOT_CONFIGURED',
      balance: null,
      monthlyQuota: null,
      sentThisMonth: null,
      failedThisMonth: null,
      lastProviderCheckAt: null,
      failoverConfigured: false,
      message: configured
        ? 'Les paramètres sont présents. La connexion et le solde doivent encore être vérifiés auprès du fournisseur.'
        : 'Aucun fournisseur SMS n’est configuré. Aucun SMS réel ne peut être envoyé.',
      security: {
        otpCodesVisible: false,
        apiSecretsExposed: false,
        adminCanReadDeliveryContent: false,
      },
    };
  }
}
