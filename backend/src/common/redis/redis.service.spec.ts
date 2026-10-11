import { ServiceUnavailableException } from '@nestjs/common';
import { RedisService } from './redis.service';

describe('RedisService', () => {
  const configService = {
    getOrThrow: jest.fn((key: string) => {
      const values: Record<string, unknown> = {
        'redis.retryCooldownMs': 1000,
        'redis.url': 'redis://localhost:6379',
        'redis.keyPrefix': 'astra:',
        'redis.connectTimeoutMs': 1000,
      };

      return values[key];
    }),
  };

  const logger = {
    error: jest.fn(),
    warn: jest.fn(),
  };

  let service: RedisService;

  beforeEach(() => {
    jest.clearAllMocks();

    service = new RedisService(
      configService as any,
      logger as any,
    );
  });

  afterEach(() => {
    const client = (service as any).client;

    if (client.status !== 'end') {
      client.disconnect();
    }
  });

  it('returns the Redis client', () => {
    expect(service.getClient()).toBeDefined();
  });

  it('sets a value without TTL', async () => {
    const client = (service as any).client;

    jest.spyOn(service, 'isHealthy').mockResolvedValue(true);
    client.set = jest.fn().mockResolvedValue('OK');

    await expect(
      service.set('key', 'value'),
    ).resolves.toBe('OK');

    expect(client.set).toHaveBeenCalledWith(
      'key',
      'value',
    );
  });

  it('sets a value with TTL', async () => {
    const client = (service as any).client;

    jest.spyOn(service, 'isHealthy').mockResolvedValue(true);
    client.set = jest.fn().mockResolvedValue('OK');

    await service.set('key', 'value', 60);

    expect(client.set).toHaveBeenCalledWith(
      'key',
      'value',
      'EX',
      60,
    );
  });

  it('gets a value', async () => {
    const client = (service as any).client;

    jest.spyOn(service, 'isHealthy').mockResolvedValue(true);
    client.get = jest.fn().mockResolvedValue('value');

    await expect(
      service.get('key'),
    ).resolves.toBe('value');

    expect(client.get).toHaveBeenCalledWith('key');
  });

  it('deletes a value', async () => {
    const client = (service as any).client;

    jest.spyOn(service, 'isHealthy').mockResolvedValue(true);
    client.del = jest.fn().mockResolvedValue(1);

    await expect(
      service.del('key'),
    ).resolves.toBe(1);

    expect(client.del).toHaveBeenCalledWith('key');
  });

  it('throws when Redis is unavailable', async () => {
    jest.spyOn(service, 'isHealthy').mockResolvedValue(false);

    await expect(
      service.get('key'),
    ).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
