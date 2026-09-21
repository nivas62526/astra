import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { SaveFileOptions, StoredFileMetadata } from './storage.types';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly rootPath: string;
  private readonly maxFileSizeBytes: number;

  constructor(configService: ConfigService) {
    const driver = configService.getOrThrow<string>('storage.driver');

    if (driver !== 'local') {
      throw new Error(
        `Storage driver '${driver}' is not configured. Only local storage is enabled in the foundation layer.`,
      );
    }

    this.rootPath = resolve(
      configService.getOrThrow<string>('storage.localPath'),
    );
    this.maxFileSizeBytes = configService.getOrThrow<number>(
      'storage.maxFileSizeBytes',
    );
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.rootPath, { recursive: true });
  }

  async save(
    key: string,
    content: Buffer,
    _options: SaveFileOptions = {},
  ): Promise<StoredFileMetadata> {
    if (!Buffer.isBuffer(content)) {
      throw new BadRequestException('Storage content must be a Buffer.');
    }

    if (content.byteLength > this.maxFileSizeBytes) {
      throw new BadRequestException(
        `File exceeds the ${this.maxFileSizeBytes}-byte storage limit.`,
      );
    }

    const path = this.resolveKey(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { flag: 'wx' });

    return this.metadata(key);
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.resolveKey(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolveKey(key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.resolveKey(key));
      return true;
    } catch {
      return false;
    }
  }

  async metadata(key: string): Promise<StoredFileMetadata> {
    const file = await stat(this.resolveKey(key));

    if (!file.isFile()) {
      throw new BadRequestException('Storage key does not identify a file.');
    }

    return {
      key,
      size: file.size,
      createdAt: file.birthtime,
      updatedAt: file.mtime,
    };
  }

  private resolveKey(key: string): string {
    if (!key || key.includes('\0')) {
      throw new BadRequestException('Storage key is invalid.');
    }

    const target = resolve(this.rootPath, key);
    const relativePath = relative(this.rootPath, target);

    if (
      relativePath === '' ||
      relativePath.startsWith(`..${sep}`) ||
      relativePath === '..'
    ) {
      throw new BadRequestException('Storage key escapes the configured root.');
    }

    return target;
  }
}
