import { ConfigService } from '@nestjs/config';
import { FishAudioTtsService } from './fish-audio-tts.service';

describe('FishAudioTtsService', () => {
  let configService: Partial<ConfigService>;
  let service: FishAudioTtsService;

  beforeEach(() => {
    configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, unknown> = {
          'tts.fishAudioApiKey': 'test_fish_key',
          'tts.fishAudioVoiceId': null,
          'tts.fishAudioModel': 's2.1-pro-free',
          'tts.fishAudioBaseUrl': 'https://api.fish.audio',
        };
        return map[key];
      }),
    };
    service = new FishAudioTtsService(configService as ConfigService);
  });

  it('reports configured when API key is present', () => {
    expect(service.isConfigured()).toBe(true);
  });

  it('reports not configured when API key is missing', () => {
    (configService.get as jest.Mock).mockReturnValue(null);
    const unconfigured = new FishAudioTtsService(configService as ConfigService);
    expect(unconfigured.isConfigured()).toBe(false);
  });

  it('returns error when API key is not set', async () => {
    (configService.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'tts.fishAudioApiKey') return null;
      return null;
    });
    const result = await service.synthesize('Hello');
    // The service instance was created with the key present, but we need a new one
    const unconfiguredService = new FishAudioTtsService(configService as ConfigService);
    const res = await unconfiguredService.synthesize('Hello');
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/API key/i);
  });

  it('returns error for empty text', async () => {
    const result = await service.synthesize('');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No text/i);
  });

  it('returns audio buffer on successful synthesis', async () => {
    const fakeAudio = Buffer.from('fake-mp3-data');
    const mockResponse = {
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(fakeAudio.buffer.slice(
        fakeAudio.byteOffset,
        fakeAudio.byteOffset + fakeAudio.byteLength,
      )),
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse as any);

    const result = await service.synthesize('Hello ASTRA');

    expect(result.success).toBe(true);
    expect(result.audio).not.toBeNull();
    expect(result.audio!.length).toBeGreaterThan(0);
    expect(result.contentType).toBe('audio/mpeg');

    (globalThis.fetch as jest.Mock).mockRestore();
  });

  it('returns error on HTTP failure', async () => {
    const mockResponse = {
      ok: false,
      status: 500,
      text: () => Promise.resolve('Internal error'),
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse as any);

    const result = await service.synthesize('Hello');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/HTTP 500/);

    (globalThis.fetch as jest.Mock).mockRestore();
  });

  it('returns error on network failure', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('Network error'));

    const result = await service.synthesize('Hello');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Network error/i);

    (globalThis.fetch as jest.Mock).mockRestore();
  });

  it('retries once without a reference voice after a provider 5xx response', async () => {
    (configService.get as jest.Mock).mockImplementation((key: string) => {
      const map: Record<string, unknown> = {
        'tts.fishAudioApiKey': 'test_fish_key',
        'tts.fishAudioVoiceId': 'reference-voice-id',
        'tts.fishAudioModel': 's2.1-pro-free',
        'tts.fishAudioBaseUrl': 'https://api.fish.audio',
      };
      return map[key];
    });
    const fakeAudio = Buffer.from('fallback-mp3');
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: () => Promise.resolve('Reference temporarily unavailable'),
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: () =>
          Promise.resolve(
            fakeAudio.buffer.slice(
              fakeAudio.byteOffset,
              fakeAudio.byteOffset + fakeAudio.byteLength,
            ),
          ),
      } as any);

    await expect(service.synthesize('Hello')).resolves.toMatchObject({
      success: true,
      audio: expect.any(Buffer),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchSpy.mock.calls[0][1].body)).toMatchObject({
      reference_id: 'reference-voice-id',
    });
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).not.toHaveProperty(
      'reference_id',
    );
    fetchSpy.mockRestore();
  });

  it('sends correct request to Fish Audio API', async () => {
    const fakeAudio = Buffer.from('mp3');
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(fakeAudio.buffer.slice(
          fakeAudio.byteOffset,
          fakeAudio.byteOffset + fakeAudio.byteLength,
        )),
      } as any);

    await service.synthesize('Test speech');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.fish.audio/v1/tts');
    expect(options.method).toBe('POST');
    expect(options.headers).toMatchObject({
      Authorization: 'Bearer test_fish_key',
      'Content-Type': 'application/json',
    });
    const body = JSON.parse(options.body);
    expect(body.text).toBe('Test speech');
    expect(body.format).toBe('mp3');

    fetchSpy.mockRestore();
  });
});
