import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { ApiModule } from '../src/common/api/api.module';
import { LoggingModule } from '../src/common/logging/logging.module';
import { RequestContextModule } from '../src/common/request-context/request-context.module';
import configuration from '../src/config/configuration';
import securityConfig from '../src/config/security.config';
import { configureHttpApplication } from '../src/http/configure-http-application';
import { ObservabilityModule } from '../src/observability/observability.module';

@Controller('foundation-probe')
class FoundationProbeController {
  @Get()
  getProbe() {
    return { status: 'alive' };
  }

  @Get('error')
  getError() {
    throw new Error('Expected foundation error.');
  }
}

describe('ASTRA API foundation (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [configuration, securityConfig],
        }),
        RequestContextModule,
        ApiModule,
        LoggingModule,
        ObservabilityModule,
      ],
      controllers: [FoundationProbeController],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureHttpApplication(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns the standard response envelope and correlation IDs', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/foundation-probe')
      .set('x-request-id', 'REQ-e2e')
      .set('x-trace-id', 'TRC-e2e')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('REQ-e2e');
    expect(response.headers['x-trace-id']).toBe('TRC-e2e');
    const responseBody: unknown = response.body;

    expect(responseBody).toMatchObject({
      success: true,
      data: { status: 'alive' },
      meta: { requestId: 'REQ-e2e', traceId: 'TRC-e2e' },
    });
  });

  it('returns the standard error envelope', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/foundation-probe/error')
      .expect(500);

    const responseBody: unknown = response.body;

    expect(responseBody).toMatchObject({
      success: false,
      statusCode: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
    });

    const error = responseBody as Record<string, unknown>;
    expect(typeof error.requestId).toBe('string');
    expect(typeof error.traceId).toBe('string');
    expect(typeof error.timestamp).toBe('string');
  });
});
