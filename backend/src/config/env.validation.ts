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

function booleanFlag(
  environment: Environment,
  key: string,
  defaultValue: boolean,
): boolean {
  const value = optionalString(environment, key);

  if (value === undefined) {
    return defaultValue;
  }

  if (value !== 'true' && value !== 'false') {
    throw new Error(`${key} must be either "true" or "false".`);
  }

  return value === 'true';
}

function positiveInteger(
  environment: Environment,
  key: string,
  defaultValue: number,
  maximum = Number.MAX_SAFE_INTEGER,
): number {
  const value = optionalString(environment, key);

  if (value === undefined) {
    return defaultValue;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new Error(`${key} must be an integer between 1 and ${maximum}.`);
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

function optionalUrl(
  environment: Environment,
  key: string,
  allowedProtocols: string[],
): string | undefined {
  const value = optionalString(environment, key);
  if (value === undefined) return undefined;
  return url(environment, key, allowedProtocols);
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

  const port = positiveInteger(environment, 'PORT', 3000, 65_535);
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
  const redisConnectTimeoutMs = positiveInteger(
    environment,
    'REDIS_CONNECT_TIMEOUT_MS',
    5000,
    300_000,
  );
  const redisRetryCooldownMs = positiveInteger(
    environment,
    'REDIS_RETRY_COOLDOWN_MS',
    5000,
    300_000,
  );
  const mongoServerSelectionTimeoutMs = positiveInteger(
    environment,
    'MONGODB_SERVER_SELECTION_TIMEOUT_MS',
    5000,
    300_000,
  );
  const qdrantTimeoutMs = positiveInteger(
    environment,
    'QDRANT_TIMEOUT_MS',
    5000,
    300_000,
  );
  const authSessionTtlMinutes = positiveInteger(
    environment,
    'AUTH_SESSION_TTL_MINUTES',
    720,
    43_200,
  );
  const allowHeaderIdentity = booleanFlag(
    environment,
    'ASTRA_ALLOW_HEADER_IDENTITY',
    nodeEnv !== 'production',
  );
  const storageMaxFileSizeBytes = positiveInteger(
    environment,
    'STORAGE_MAX_FILE_SIZE_BYTES',
    26_214_400,
  );
  const tradingMaxRiskPerTradeInr = positiveInteger(
    environment,
    'TRADING_MAX_RISK_PER_TRADE_INR',
    5_000,
    100_000_000,
  );
  const rateLimitTtlMs = positiveInteger(
    environment,
    'RATE_LIMIT_TTL_MS',
    60_000,
    3_600_000,
  );
  const rateLimitMax = positiveInteger(
    environment,
    'RATE_LIMIT_MAX',
    100,
    100_000,
  );
  const jarvisGroqTimeoutMs = positiveInteger(
    environment,
    'JARVIS_GROQ_TIMEOUT_MS',
    30_000,
    300_000,
  );
  const fridayOllamaTimeoutMs = positiveInteger(
    environment,
    'FRIDAY_OLLAMA_TIMEOUT_MS',
    90_000,
    600_000,
  );
  const speechToTextTimeoutMs = positiveInteger(
    environment,
    'SPEECH_TO_TEXT_TIMEOUT_MS',
    30_000,
    300_000,
  );
  const jarvisGroqBaseUrl = optionalUrl(environment, 'JARVIS_GROQ_BASE_URL', [
    'https:',
  ]);
  const fridayOllamaBaseUrl = optionalUrl(environment, 'FRIDAY_OLLAMA_BASE_URL', [
    'http:',
    'https:',
  ]);
  const speechToTextGroqBaseUrl = optionalUrl(
    environment,
    'SPEECH_TO_TEXT_GROQ_BASE_URL',
    ['https:'],
  );

  return {
    ...environment,
    NODE_ENV: nodeEnv,
    PORT: String(port),
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    MONGODB_URL: mongoUrl,
    QDRANT_URL: qdrantUrl,
    REDIS_CONNECT_TIMEOUT_MS: String(redisConnectTimeoutMs),
    REDIS_RETRY_COOLDOWN_MS: String(redisRetryCooldownMs),
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: String(mongoServerSelectionTimeoutMs),
    QDRANT_TIMEOUT_MS: String(qdrantTimeoutMs),
    STORAGE_MAX_FILE_SIZE_BYTES: String(storageMaxFileSizeBytes),
    TRADING_MAX_RISK_PER_TRADE_INR: String(tradingMaxRiskPerTradeInr),
    AUTH_SESSION_TTL_MINUTES: String(authSessionTtlMinutes),
    ASTRA_ALLOW_HEADER_IDENTITY: String(allowHeaderIdentity),
    RATE_LIMIT_TTL_MS: String(rateLimitTtlMs),
    RATE_LIMIT_MAX: String(rateLimitMax),
    ...(jarvisGroqBaseUrl ? { JARVIS_GROQ_BASE_URL: jarvisGroqBaseUrl } : {}),
    ...(fridayOllamaBaseUrl
      ? { FRIDAY_OLLAMA_BASE_URL: fridayOllamaBaseUrl }
      : {}),
    ...(speechToTextGroqBaseUrl
      ? { SPEECH_TO_TEXT_GROQ_BASE_URL: speechToTextGroqBaseUrl }
      : {}),
    JARVIS_GROQ_TIMEOUT_MS: String(jarvisGroqTimeoutMs),
    FRIDAY_OLLAMA_TIMEOUT_MS: String(fridayOllamaTimeoutMs),
    SPEECH_TO_TEXT_TIMEOUT_MS: String(speechToTextTimeoutMs),
  };
}
