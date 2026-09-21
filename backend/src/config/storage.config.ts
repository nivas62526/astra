import { registerAs } from '@nestjs/config';

export default registerAs('storage', () => ({
  driver: process.env.STORAGE_DRIVER ?? 'local',
  localPath: process.env.STORAGE_LOCAL_PATH ?? './storage',
  maxFileSizeBytes: Number(process.env.STORAGE_MAX_FILE_SIZE_BYTES ?? 26214400),
}));
