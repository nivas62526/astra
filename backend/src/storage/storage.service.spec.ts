import { BadRequestException } from '@nestjs/common';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  const rootPath = '.tmp-storage-test';

  const configService = {
    getOrThrow: jest.fn((key: string) => {
      const values: Record<string, unknown> = {
        'storage.driver': 'local',
        'storage.localPath': rootPath,
        'storage.maxFileSizeBytes': 1024,
      };

      return values[key];
    }),
  };

  let service: StorageService;

  beforeEach(() => {
    service = new StorageService(configService as any);
  });

  afterEach(async () => {
    await service.delete('nested/test.txt').catch(() => undefined);
    await service.delete('test.txt').catch(() => undefined);
  });

  it('saves, reads, checks existence, and returns metadata', async () => {
    await service.onModuleInit();

    const content = Buffer.from('ASTRA foundation test');

    const metadata = await service.save(
      'test.txt',
      content,
    );

    expect(metadata.key).toBe('test.txt');
    expect(metadata.size).toBe(content.length);

    await expect(service.exists('test.txt')).resolves.toBe(true);

    await expect(
      service.read('test.txt'),
    ).resolves.toEqual(content);

    const storedMetadata = await service.metadata('test.txt');

    expect(storedMetadata.size).toBe(content.length);
    expect(storedMetadata.createdAt.getTime()).toBeGreaterThan(0);
    expect(storedMetadata.updatedAt.getTime()).toBeGreaterThan(0);
  });

  it('deletes stored files', async () => {
    await service.onModuleInit();

    await service.save(
      'test.txt',
      Buffer.from('delete me'),
    );

    await service.delete('test.txt');

    await expect(
      service.exists('test.txt'),
    ).resolves.toBe(false);
  });

  it('rejects non-buffer content', async () => {
    await service.onModuleInit();

    await expect(
      service.save('test.txt', 'invalid' as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects files exceeding the configured size limit', async () => {
    await service.onModuleInit();

    const content = Buffer.alloc(1025);

    await expect(
      service.save('test.txt', content),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects path traversal', async () => {
    await service.onModuleInit();

    await expect(
      service.save('../outside.txt', Buffer.from('blocked')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid storage keys', async () => {
    await service.onModuleInit();

    await expect(
      service.save('', Buffer.from('invalid')),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.save('bad\0key', Buffer.from('invalid')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported storage drivers', () => {
    configService.getOrThrow.mockImplementation(
      (key: string) => {
        if (key === 'storage.driver') {
          return 's3';
        }

        return {
          'storage.localPath': rootPath,
          'storage.maxFileSizeBytes': 1024,
        }[key];
      },
    );

    expect(
      () => new StorageService(configService as any),
    ).toThrow(
      "Storage driver 's3' is not configured.",
    );
  });
});
