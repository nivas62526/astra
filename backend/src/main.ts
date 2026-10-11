import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureHttpApplication } from './http/configure-http-application';

export async function createApplication(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule);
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
