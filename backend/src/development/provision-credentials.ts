const CONFIRMATION_VALUE = 'PROVISION_LOCAL_CREDENTIALS';

function requireConfirmation(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'This local development credential provisioning command cannot run in production.',
    );
  }
  if (process.env.ASTRA_DEV_PROVISION_CONFIRM !== CONFIRMATION_VALUE) {
    throw new Error(
      'Set ASTRA_DEV_PROVISION_CONFIRM=PROVISION_LOCAL_CREDENTIALS to acknowledge this local credential change.',
    );
  }
}

async function bootstrap(): Promise<void> {
  requireConfirmation();

  const username = process.argv[2]?.trim();
  const password = process.env.ASTRA_CREDENTIAL_PASSWORD;

  if (!username || !password) {
    throw new Error(
      'Usage: ASTRA_DEV_PROVISION_CONFIRM=PROVISION_LOCAL_CREDENTIALS ASTRA_CREDENTIAL_PASSWORD=<secret> npm run provision:credentials -- <username>',
    );
  }

  const [{ NestFactory }, { AppModule }, { AuthService }] = await Promise.all([
    import('@nestjs/core'),
    import('../app.module.js'),
    import('../identity/auth.service.js'),
  ]);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const authService = app.get(AuthService);
    const actorUeid = await authService.setPassword(username, password);
    console.log(
      JSON.stringify({
        username,
        actorUeid,
        message:
          'Credential stored as a scrypt hash. The password was not logged or persisted anywhere else.',
      }),
    );
  } finally {
    await app.close();
  }
}

void bootstrap();
