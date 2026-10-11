import { validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  const minimumEnvironment = {
    DATABASE_URL: 'postgresql://astra:secret@localhost:5432/astra',
  };

  it('applies safe local infrastructure defaults', () => {
    expect(validateEnvironment(minimumEnvironment)).toMatchObject({
      NODE_ENV: 'development',
      PORT: '3000',
      REDIS_URL: 'redis://localhost:6379',
      MONGODB_URL: 'mongodb://localhost:27017',
      QDRANT_URL: 'http://localhost:6333',
    });
  });

  it('rejects an invalid server port', () => {
    expect(() =>
      validateEnvironment({ ...minimumEnvironment, PORT: '70000' }),
    ).toThrow('PORT must be an integer between 1 and 65535.');
  });

  it('rejects an invalid dependency timeout', () => {
    expect(() =>
      validateEnvironment({
        ...minimumEnvironment,
        REDIS_CONNECT_TIMEOUT_MS: 'not-a-number',
      }),
    ).toThrow('REDIS_CONNECT_TIMEOUT_MS must be an integer');
  });

  it('rejects an infrastructure URL with the wrong protocol', () => {
    expect(() =>
      validateEnvironment({
        ...minimumEnvironment,
        REDIS_URL: 'http://localhost:6379',
      }),
    ).toThrow('REDIS_URL must be a valid URL');
  });
});
