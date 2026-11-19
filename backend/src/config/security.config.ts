import { registerAs } from '@nestjs/config';

export default registerAs('security', () => ({
  corsOrigins: (
    process.env.CORS_ORIGINS ??
    'http://localhost:4200,http://127.0.0.1:4200'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  bodyLimit: process.env.HTTP_BODY_LIMIT ?? '1mb',
  rateLimit: {
    ttlMs: Number(process.env.RATE_LIMIT_TTL_MS ?? 60000),
    limit: Number(process.env.RATE_LIMIT_MAX ?? 100),
  },
  auth: {
    sessionTtlMinutes: Number(process.env.AUTH_SESSION_TTL_MINUTES ?? 720),
    // The identity header is a local-development compatibility path only.
    // Production must use bearer session tokens.
    allowHeaderIdentity:
      (process.env.ASTRA_ALLOW_HEADER_IDENTITY ??
        (process.env.NODE_ENV === 'production' ? 'false' : 'true')) === 'true',
  },
}));
