import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type TextbeeDevice = {
  _id?: string;
  enabled?: boolean;
  isDefault?: boolean;
  name?: string;
  model?: string;
  sentSMSCount?: number;
  lastSeenAt?: string;
  lastHeartbeat?: string;
  heartbeatIntervalMinutes?: number;
};

type TextbeeHealth = {
  configured: boolean;
  connected: boolean;
  deviceReady: boolean;
  device: { name: string | null; model: string | null; enabled: boolean; isDefault: boolean; lastHeartbeat: string | null; heartbeatFresh: boolean } | null;
  accountTotals: { sentAllTime: number | null; registeredDevices: number | null } | null;
  reason: string | null;
  checkedAt: Date;
};

@Injectable()
export class TextbeeProvider {
  private readonly baseUrl: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = (
      this.config.get<string>('TEXTBEE_BASE_URL')?.trim() ||
      'https://api.textbee.dev/api/v1'
    ).replace(/\/+$/, '');
  }

  private get apiKey(): string {
    return this.config.get<string>('TEXTBEE_API_KEY')?.trim() || '';
  }

  private get deviceId(): string {
    return this.config.get<string>('TEXTBEE_DEVICE_ID')?.trim() || '';
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.deviceId);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.apiKey) {
      throw new ServiceUnavailableException('TEXTBEE_NOT_CONFIGURED');
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          'x-api-key': this.apiKey,
          'content-type': 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableException('TEXTBEE_UNREACHABLE');
    }

    if (!response.ok) {
      // Never return provider response bodies: they may contain operational details.
      throw new ServiceUnavailableException(`TEXTBEE_HTTP_${response.status}`);
    }

    return (await response.json()) as T;
  }

  async checkConnection(): Promise<TextbeeHealth> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        connected: false,
        deviceReady: false,
        device: null,
        accountTotals: null,
        reason: 'TEXTBEE_CREDENTIALS_OR_DEVICE_MISSING',
        checkedAt: new Date(),
      };
    }

    try {
      const [statsResponse, devicesResponse] = await Promise.all([
        this.request<{ data?: { totalSentSMSCount?: number; totalDeviceCount?: number } }>(
          '/gateway/stats',
        ),
        this.request<{ data?: TextbeeDevice[] }>('/gateway/devices'),
      ]);
      const devices = Array.isArray(devicesResponse.data) ? devicesResponse.data : [];
      const device = devices.find((item) => item._id === this.deviceId);
      const heartbeatAt = device?.lastHeartbeat ? Date.parse(device.lastHeartbeat) : Number.NaN;
      const heartbeatWindowMs = (device?.heartbeatIntervalMinutes ?? 30) * 2 * 60_000;
      const heartbeatFresh = Number.isFinite(heartbeatAt) && heartbeatAt <= Date.now() && Date.now() - heartbeatAt <= heartbeatWindowMs;
      const deviceReady = Boolean(device?.enabled && heartbeatFresh);

      return {
        configured: true,
        connected: true,
        deviceReady,
        device: device
          ? {
              name: device.name ?? null,
              model: device.model ?? null,
              enabled: Boolean(device.enabled),
              isDefault: Boolean(device.isDefault),
              lastHeartbeat: device.lastHeartbeat ?? null,
              heartbeatFresh,
            }
          : null,
        accountTotals: {
          sentAllTime: statsResponse.data?.totalSentSMSCount ?? null,
          registeredDevices: statsResponse.data?.totalDeviceCount ?? devices.length,
        },
        reason: !device ? 'TEXTBEE_DEVICE_NOT_FOUND' : !device.enabled ? 'TEXTBEE_DEVICE_DISABLED' : !heartbeatFresh ? 'TEXTBEE_DEVICE_HEARTBEAT_STALE' : null,
        checkedAt: new Date(),
      };
    } catch (error) {
      return {
        configured: true,
        connected: false,
        deviceReady: false,
        device: null,
        accountTotals: null,
        reason:
          error instanceof ServiceUnavailableException
            ? error.message
            : 'TEXTBEE_CHECK_FAILED',
        checkedAt: new Date(),
      };
    }
  }

  async sendSms(recipient: string, message: string) {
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
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('TEXTBEE_NOT_CONFIGURED');
    }
    if (!/^\+[1-9]\d{7,14}$/.test(recipient)) {
      throw new Error('SMS_RECIPIENT_MUST_USE_E164');
    }
    if (!message.trim() || Buffer.byteLength(message, 'utf8') > 9000) {
      throw new Error('SMS_MESSAGE_INVALID');
    }

    const health = await this.checkConnection();
    if (!health.connected || !health.deviceReady) {
      throw new ServiceUnavailableException('TEXTBEE_DEVICE_NOT_READY');
    }

    const result = await this.request<{
      data?: { smsBatchId?: string };
      smsBatchId?: string;
    }>('/gateway/send-sms', {
      method: 'POST',
      body: JSON.stringify({
        recipients: [recipient],
        message,
        deviceId: this.deviceId,
      }),
    });

    return {
      accepted: true,
      batchId: result.data?.smsBatchId ?? result.smsBatchId ?? null,
    };
  }
}
