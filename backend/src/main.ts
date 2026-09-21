import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { json } from 'express';
import { GlobalExceptionFilter } from './common/errors/global-exception.filter';
import { ApiResponseInterceptor } from './common/api/api-response.interceptor';
import { RequestContextMiddleware } from './common/request-context/request-context.middleware';
import { HttpLoggingInterceptor } from './observability/http-logging.interceptor';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const requestContextMiddleware = app.get(RequestContextMiddleware);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableCors({
    origin: configService.getOrThrow<string[]>('security.corsOrigins'),
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  });
  app.use(
    json({ limit: configService.getOrThrow<string>('security.bodyLimit') }),
  );
  app.use(requestContextMiddleware.use.bind(requestContextMiddleware));
  app.useGlobalFilters(app.get(GlobalExceptionFilter));
  app.useGlobalInterceptors(
    app.get(HttpLoggingInterceptor),
    app.get(ApiResponseInterceptor),
  );

  // Global API prefix
  app.setGlobalPrefix(configService.getOrThrow<string>('app.api.prefix'));

  // URI API versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: configService.getOrThrow<string>('app.api.version'),
  });

  // Global request validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger / OpenAPI
  const swaggerConfig = new DocumentBuilder()
    .setTitle('ASTRA AI API')
    .setDescription(
      'ASTRA AI — Personal AI Voice Assistant with Market Intelligence',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .addApiKey(
      { type: 'apiKey', in: 'header', name: 'x-astra-user-ueid' },
      'astra-identity',
    )
    .build();

  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);

  SwaggerModule.setup('api/docs', app, swaggerDocument);

  await app.listen(configService.getOrThrow<number>('app.port'));
}

void bootstrap();
