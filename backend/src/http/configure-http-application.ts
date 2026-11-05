import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json } from 'express';
import helmet from 'helmet';
import { ApiResponseInterceptor } from '../common/api/api-response.interceptor';
import { GlobalExceptionFilter } from '../common/errors/global-exception.filter';
import { RequestContextMiddleware } from '../common/request-context/request-context.middleware';
import { HttpLoggingInterceptor } from '../observability/http-logging.interceptor';

export function configureHttpApplication(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const requestContextMiddleware = app.get(RequestContextMiddleware);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableCors({
    origin: configService.getOrThrow<string[]>('security.corsOrigins'),
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-astra-user-ueid', 'x-astra-device-ueid'],
    credentials: true,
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
  app.setGlobalPrefix(configService.getOrThrow<string>('app.api.prefix'));
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: configService.getOrThrow<string>('app.api.version'),
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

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

  SwaggerModule.setup(
    'api/docs',
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
  );
}
