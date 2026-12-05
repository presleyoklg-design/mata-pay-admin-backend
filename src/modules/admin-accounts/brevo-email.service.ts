import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class BrevoEmailService {
  private readonly logger = new Logger(BrevoEmailService.name);

  constructor(private readonly config: ConfigService) {}

  async sendCustomerVerificationCode(to: string, code: string): Promise<string> {
    const apiKey = this.config.get<string>('BREVO_API_KEY');
    const senderEmail = this.config.get<string>('BREVO_SENDER_EMAIL');
    const senderName = this.config.get<string>('BREVO_SENDER_NAME') || 'MATA-PAY';

    const missingConfig = [
      !apiKey ? 'BREVO_API_KEY' : null,
      !senderEmail ? 'BREVO_SENDER_EMAIL' : null,
    ].filter((key): key is string => Boolean(key));
    if (missingConfig.length || !/^\S+@\S+\.\S+$/.test(senderEmail || '')) {
      this.logger.error(`Configuration Brevo client incomplète : ${missingConfig.join(', ') || 'BREVO_SENDER_EMAIL invalide'}`);
      throw new ServiceUnavailableException('Le service e-mail n’est pas configuré.');
    }

    let response: Response;
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': apiKey! },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject: 'Vérification de votre adresse e-mail — MATA-PAY',
          textContent: `Votre code de vérification MATA-PAY est : ${code}. Il expire dans 10 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      const errorType = error instanceof Error ? error.name : 'UnknownError';
      this.logger.error(`Échec de connexion à Brevo pour un code client (type: ${errorType}).`);
      throw new ServiceUnavailableException('Envoi du message de vérification indisponible.');
    }
    if (!response.ok) {
      this.logger.error(`Brevo a refusé l’envoi du code client (HTTP ${response.status}).`);
      throw new ServiceUnavailableException('Le fournisseur e-mail a refusé la demande.');
    }
    const payload = (await response.json().catch(() => null)) as { messageId?: unknown } | null;
    if (!payload || typeof payload.messageId !== 'string' || !payload.messageId.trim()) {
      throw new ServiceUnavailableException('Réponse du fournisseur e-mail invalide.');
    }
    return payload.messageId;
  }

  async sendVerificationCode(to: string, code: string): Promise<string> {
    const apiKey = this.config.get<string>('BREVO_API_KEY');
    const senderEmail = this.config.get<string>('BREVO_SENDER_EMAIL');
    const senderName = this.config.get<string>('BREVO_SENDER_NAME') || 'MATA-PAY ADMIN';

    if (!apiKey || !senderEmail || !/^\S+@\S+\.\S+$/.test(senderEmail)) {
      throw new ServiceUnavailableException('Le service e-mail n’est pas configuré.');
    }

    let response: Response;
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey!,
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject: 'Vérification de votre adresse e-mail — MATA-PAY ADMIN',
          textContent: `Votre code de vérification MATA-PAY ADMIN est : ${code}. Il expire dans 10 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableException('Envoi du message de vérification indisponible.');
    }

    if (!response.ok) {
      // Do not expose provider response bodies or credentials to API callers.
      throw new ServiceUnavailableException('Le fournisseur e-mail a refusé la demande.');
    }

    const payload = (await response.json().catch(() => null)) as
      | { messageId?: unknown }
      | null;
    if (!payload || typeof payload.messageId !== 'string' || !payload.messageId.trim()) {
      throw new ServiceUnavailableException('Réponse du fournisseur e-mail invalide.');
    }
    return payload.messageId;
  }
  async sendAdminInvitation(to: string, acceptUrl: string, roleCode: string, expiresAt: Date): Promise<string> {
    const apiKey = this.config.get<string>('BREVO_API_KEY');
    const senderEmail = this.config.get<string>('BREVO_SENDER_EMAIL');
    const senderName = this.config.get<string>('BREVO_SENDER_NAME') || 'MATA-PAY ADMIN';
    if (!apiKey || !senderEmail || !/^\S+@\S+\.\S+$/.test(senderEmail)) {
      throw new ServiceUnavailableException('Le service e-mail n’est pas configuré.');
    }
    let response: Response;
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': apiKey! },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject: 'Invitation à rejoindre MATA-PAY ADMIN',
          textContent: [
            'Vous avez reçu une invitation à rejoindre le portail MATA-PAY ADMIN.',
            `Rôle proposé : ${roleCode}.`,
            'Pour compléter votre dossier, ouvrez ce lien sécurisé :',
            acceptUrl,
            `Cette invitation expire le ${expiresAt.toISOString()}.`,
            'Le compte restera en attente de validation après l’envoi du formulaire.',
            'Si vous n’attendiez pas cette invitation, ignorez ce message.',
          ].join('\n\n'),
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableException('Envoi de l’invitation indisponible.');
    }
    if (!response.ok) throw new ServiceUnavailableException('Le fournisseur e-mail a refusé la demande.');
    const payload = (await response.json().catch(() => null)) as { messageId?: unknown } | null;
    if (!payload || typeof payload.messageId !== 'string' || !payload.messageId.trim()) {
      throw new ServiceUnavailableException('Réponse du fournisseur e-mail invalide.');
    }
    return payload.messageId;
  }

}
