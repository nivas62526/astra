import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from './app.module';
import { configureHttpApplication } from './http/configure-http-application';

export async function createApplication(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule);
  app.useWebSocketAdapter(
    new WsAdapter(app, {
      // The desktop channel uses typed protocol envelopes. Nest's default WS
      // adapter expects { event, data }, which otherwise silently drops every
      // REGISTER and EXECUTION_REPORT message before the gateway sees it.
      messageParser: (data) => {
        const envelope = JSON.parse(data.toString());
        return { event: envelope.type, data: envelope };
      },
    }),
  );
  configureHttpApplication(app);

  return app;
}

async function bootstrap() {
  const app = await createApplication();
  const configService = app.get(ConfigService);

  await app.listen(configService.getOrThrow<number>('app.port'));
}

if (require.main === module) {
  void bootstrap();
}
