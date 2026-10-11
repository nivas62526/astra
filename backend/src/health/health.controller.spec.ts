import { Test, TestingModule } from '@nestjs/testing';
import { HealthService } from './health.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  let healthService: any;

  beforeEach(async () => {
    healthService = {
      getLiveness: jest.fn(),
      getReadiness: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: HealthService,
          useValue: healthService,
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns readiness from the root health endpoint', async () => {
    const readiness = {
      status: 'ready',
      services: {
        postgres: 'up',
        mongodb: 'up',
        redis: 'up',
        qdrant: 'up',
      },
      service: 'ASTRA AI Backend',
    };

    healthService.getReadiness.mockResolvedValue(readiness);

    await expect(controller.getReadiness()).resolves.toEqual(readiness);
    expect(healthService.getReadiness).toHaveBeenCalledTimes(1);
  });

  it('returns liveness from the live endpoint', () => {
    const liveness = {
      status: 'alive',
      service: 'ASTRA AI Backend',
    };

    healthService.getLiveness.mockReturnValue(liveness);

    expect(controller.getLiveness()).toEqual(liveness);
    expect(healthService.getLiveness).toHaveBeenCalledTimes(1);
  });

  it('returns readiness details from the ready endpoint', async () => {
    const readiness = {
      status: 'not_ready',
      services: {
        postgres: 'up',
        mongodb: 'down',
        redis: 'up',
        qdrant: 'up',
      },
      service: 'ASTRA AI Backend',
    };

    healthService.getReadiness.mockResolvedValue(readiness);

    await expect(controller.getReadinessDetails()).resolves.toEqual(readiness);
    expect(healthService.getReadiness).toHaveBeenCalledTimes(1);
  });
});
