const VALID_ENVIRONMENTS = new Set(['development', 'test', 'production']);

type Environment = Record<string, unknown>;

function optionalString(
  environment: Environment,
  key: string,
): string | undefined {
  const value = environment[key];

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new Error(`${key} must be a string.`);
  }

  return value;
}

function positiveInteger(
  environment: Environment,
  key: string,
  defaultValue: number,
): number {
  const value = optionalString(environment, key);

  if (value === undefined) {
    return defaultValue;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) {
    throw new Error(`${key} must be an integer between 1 and 65535.`);
  }

  return parsed;
}

function url(
  environment: Environment,
  key: string,
  allowedProtocols: string[],
  defaultValue?: string,
): string {
  const value = optionalString(environment, key) ?? defaultValue;

  if (!value) {
    throw new Error(`${key} is required.`);
  }

  try {
    const parsedUrl = new URL(value);

    if (!allowedProtocols.includes(parsedUrl.protocol)) {
      throw new Error(`${key} has an unsupported protocol.`);
    }
  } catch {
    throw new Error(
      `${key} must be a valid URL with one of these protocols: ${allowedProtocols.join(', ')}.`,
    );
  }

  return value;
}

/**
 * The only place runtime environment variables are validated. Feature modules
 * consume the resulting configuration through ConfigService instead of
 * reading process.env directly.
 */
export function validateEnvironment(environment: Environment): Environment {
  const nodeEnv = optionalString(environment, 'NODE_ENV') ?? 'development';

  if (!VALID_ENVIRONMENTS.has(nodeEnv)) {
    throw new Error(
      'NODE_ENV must be one of development, test, or production.',
    );
  }

  const port = positiveInteger(environment, 'PORT', 3000);
  const databaseUrl = url(environment, 'DATABASE_URL', [
    'postgres:',
    'postgresql:',
  ]);
  const redisUrl = url(
    environment,
    'REDIS_URL',
    ['redis:', 'rediss:'],
    'redis://localhost:6379',
  );
  const mongoUrl = url(
    environment,
    'MONGODB_URL',
    ['mongodb:', 'mongodb+srv:'],
    'mongodb://localhost:27017',
  );
  const qdrantUrl = url(
    environment,
    'QDRANT_URL',
    ['http:', 'https:'],
    'http://localhost:6333',
  );

  return {
    ...environment,
    NODE_ENV: nodeEnv,
    PORT: String(port),
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    MONGODB_URL: mongoUrl,
    QDRANT_URL: qdrantUrl,
  };
}
