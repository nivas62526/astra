import { registerAs } from '@nestjs/config';

export default registerAs('ai', () => ({
  provider: process.env.AI_PROVIDER ?? null,
  apiKey: process.env.AI_API_KEY ?? null,
}));
