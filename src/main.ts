import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { deriveMfaEncryptionKey } from './modules/auth/mfa-encryption-key';

async function bootstrap(): Promise<void> {
  if (process.env.MFA_REQUIRED === 'true') {
    try {
      // Keep startup validation identical to TOTP encryption/decryption and bootstrap.
      // The protected source secret is derived with the shared HKDF-SHA256 helper.
      deriveMfaEncryptionKey(process.env.MFA_ENCRYPTION_KEY ?? '');
    } catch {
      throw new Error('MFA_REQUIRED=true exige une MFA_ENCRYPTION_KEY valide (64 à 512 caractères aléatoires).');
    }
  }

  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV === 'production' && allowedOrigins.length === 0) {
    throw new Error('CORS_ALLOWED_ORIGINS doit contenir au moins une origine autorisée en production.');
  }

  const allowedOriginSet = new Set(allowedOrigins);
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
      // Les appels sans en-tête Origin (ex. services serveur-à-serveur) restent possibles.
      if (!origin || allowedOriginSet.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origine non autorisée par la politique CORS.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    maxAge: 600,
  });

  const express = app.getHttpAdapter().getInstance();
  // Render terminates the public connection at one trusted proxy hop.
  // Override TRUST_PROXY_HOPS only when the deployment topology has been verified.
  const trustProxyHops = Number(
    process.env.TRUST_PROXY_HOPS ?? (process.env.NODE_ENV === 'production' ? '1' : '0'),
  );
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS doit être un entier positif ou nul.');
  }
  express.set('trust proxy', trustProxyHops);
  express.disable('x-powered-by');
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
