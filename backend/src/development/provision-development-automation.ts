const CONFIRMATION_VALUE = 'PROVISION_LOCAL_DEVELOPMENT_AUTOMATION';

function usage(): never {
  throw new Error(
    'Usage: ASTRA_DEV_PROVISION_CONFIRM=PROVISION_LOCAL_DEVELOPMENT_AUTOMATION npm run provision:dev-automation -- <username> <display-name> <device-id> [device-display-name]',
  );
}

async function bootstrap(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('This local development provisioning command cannot run in production.');
  }
  if (process.env.ASTRA_DEV_PROVISION_CONFIRM !== CONFIRMATION_VALUE) {
    throw new Error(
      'Set ASTRA_DEV_PROVISION_CONFIRM=PROVISION_LOCAL_DEVELOPMENT_AUTOMATION to acknowledge this local database provisioning action.',
    );
  }

  const [username, displayName, deviceId, deviceDisplayName] = process.argv.slice(2);
  if (!username || !displayName || !deviceId) usage();

  // Defer application imports until after the confirmation gate. A rejected
  // invocation must not initialize database or integration clients.
  const [{ NestFactory }, { AppModule }, { DevelopmentAutomationProvisionerService }] =
    await Promise.all([
      import('@nestjs/core'),
      import('../app.module.js'),
      import('./development-automation-provisioner.service.js'),
    ]);
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const provisioner = app.get(DevelopmentAutomationProvisionerService);
    const result = await provisioner.provision({
      username,
      displayName,
      deviceId,
      deviceDisplayName,
    });
    console.log(
      JSON.stringify({
        actorUeid: result.actorUeid,
        deviceUeid: result.deviceUeid,
        message:
          'Build Work Buddy with these identifiers through ASTRA_ACTOR_UEID and ASTRA_DEVICE_UEID.',
      }),
    );
  } finally {
    await app.close();
  }
}

void bootstrap();
