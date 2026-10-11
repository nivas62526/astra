import { registerAs } from '@nestjs/config';

export default registerAs('mongodb', () => ({
  url: process.env.MONGODB_URL ?? 'mongodb://localhost:27017',
  database: process.env.MONGODB_DATABASE ?? 'astra_db',
  serverSelectionTimeoutMs: Number(
    process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS ?? 5000,
  ),
}));
