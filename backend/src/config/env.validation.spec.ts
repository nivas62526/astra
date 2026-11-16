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

  it('validates the independent named-assistant endpoints and timeouts', () => {
    expect(
      validateEnvironment({
        ...minimumEnvironment,
        JARVIS_GROQ_BASE_URL: 'https://api.groq.com/openai/v1',
        JARVIS_GROQ_TIMEOUT_MS: '30000',
        FRIDAY_OLLAMA_BASE_URL: 'http://127.0.0.1:11434/v1',
        FRIDAY_OLLAMA_TIMEOUT_MS: '90000',
      }),
    ).toMatchObject({
      JARVIS_GROQ_TIMEOUT_MS: '30000',
      FRIDAY_OLLAMA_TIMEOUT_MS: '90000',
    });
  });

  it('rejects a non-local-agent URL with the wrong protocol', () => {
    expect(() =>
      validateEnvironment({
        ...minimumEnvironment,
        JARVIS_GROQ_BASE_URL: 'http://api.groq.com/openai/v1',
      }),
    ).toThrow('JARVIS_GROQ_BASE_URL must be a valid URL');
  });
});
