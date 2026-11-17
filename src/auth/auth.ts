import 'dotenv/config';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { dash } from '@better-auth/infra';
import type { PrismaService } from '../prisma/prisma.service.js';

export function getAuthBaseURL() {
  return (
    process.env.BETTER_AUTH_URL ??
    process.env.RENDER_EXTERNAL_URL ??
    'http://localhost:3000'
  );
}

export function getTrustedOrigins() {
  const baseURL = getAuthBaseURL();
  return [
    ...new Set([
      new URL(baseURL).origin,
      ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ]),
  ];
}

export function createAuth(prisma: PrismaService) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      'BETTER_AUTH_SECRET must contain at least 32 random characters.',
    );
  }

  const apiKey = process.env.BETTER_AUTH_API_KEY;
  return betterAuth({
    appName: 'backend-nestjs',
    baseURL: getAuthBaseURL(),
    basePath: '/api/auth',
    secret,
    trustedOrigins: getTrustedOrigins(),
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    emailAndPassword: { enabled: true },
    advanced: {
      database: { generateId: 'serial' },
      disableOriginCheck: false,
      disableCSRFCheck: false,
    },
    plugins:
      apiKey && process.env.BETTER_AUTH_DASH_ENABLED === 'true'
        ? [dash({ apiKey, activityTracking: { enabled: true } })]
        : [],
  });
}
