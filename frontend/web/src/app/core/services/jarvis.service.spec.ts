import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { JarvisService } from './jarvis.service';

describe('JarvisService', () => {
  let service: JarvisService;
  let http: HttpTestingController;

  beforeEach(() => {
    window.__ASTRA_RUNTIME_CONFIG__ = {
      apiBaseUrl: 'https://astra.test/api/v1',
      userUeid: 'USR-TEST-001',
      sessionToken: '',
    };
    window.localStorage.removeItem('astra.sessionToken');

    TestBed.configureTestingModule({
      providers: [
        JarvisService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(JarvisService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    window.__ASTRA_RUNTIME_CONFIG__ = undefined;
    window.localStorage.removeItem('astra.sessionToken');
  });

  it('uses the development identity header when no session token exists', () => {
    let completed = false;
    service
      .submitTurn({ agent: 'JARVIS', message: 'hello', client: 'WEB' })
      .subscribe(() => (completed = true));

    const request = http.expectOne(
      'https://astra.test/api/v1/jarvis/turns',
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('x-astra-user-ueid')).toBe(
      'USR-TEST-001',
    );
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.body).toEqual(
      expect.objectContaining({
        agent: 'JARVIS',
        message: 'hello',
        client: 'WEB',
      }),
    );

    request.flush({
      success: true,
      data: {
        version: 'JARVIS-TURN-1.0',
        agent: 'JARVIS',
        status: 'COMPLETED',
        turnUeid: 'TURN-1',
        conversationUeid: 'CON-1',
        userMessage: { ueid: 'MSG-1', role: 'user', content: 'hello' },
        assistant: {
          status: 'COMPLETED',
          provider: 'test',
          message: { ueid: 'MSG-2', role: 'assistant', content: 'hi' },
        },
        limitations: [],
      },
    });

    expect(completed).toBe(true);
  });

  it('prefers a bearer session and omits the development header', () => {
    window.localStorage.setItem('astra.sessionToken', 'ast_test_token');
    service
      .submitTurn({ agent: 'FRIDAY', message: 'hello', client: 'WEB' })
      .subscribe();

    const request = http.expectOne(
      'https://astra.test/api/v1/jarvis/turns',
    );
    expect(request.request.headers.get('Authorization')).toBe(
      'Bearer ast_test_token',
    );
    expect(request.request.headers.has('x-astra-user-ueid')).toBe(false);

    request.flush({
      success: true,
      data: {
        version: 'JARVIS-TURN-1.0',
        agent: 'FRIDAY',
        status: 'COMPLETED',
        turnUeid: 'TURN-2',
        conversationUeid: 'CON-2',
        userMessage: { ueid: 'MSG-3', role: 'user', content: 'hello' },
        assistant: {
          status: 'COMPLETED',
          provider: 'test',
          message: { ueid: 'MSG-4', role: 'assistant', content: 'hi' },
        },
        limitations: [],
      },
    });
  });

  it('transcribes with the bearer session and never the development header', async () => {
    window.localStorage.setItem('astra.sessionToken', 'ast_test_token');
    const pending = service.transcribeSpeech(
      new Blob(['voice'], { type: 'audio/webm' }),
    );

    const request = http.expectOne(
      'https://astra.test/api/v1/jarvis/transcriptions',
    );
    expect(request.request.headers.get('Authorization')).toBe(
      'Bearer ast_test_token',
    );
    expect(request.request.headers.has('x-astra-user-ueid')).toBe(false);
    expect(request.request.body).toBeInstanceOf(FormData);

    request.flush({ success: true, data: { text: 'hello ASTRA' } });
    await expect(pending).resolves.toBe('hello ASTRA');
  });

  it('returns playable Fish Audio bytes with the same authenticated session', async () => {
    window.localStorage.setItem('astra.sessionToken', 'ast_test_token');
    const pending = service.fetchSpeechAudio('hello');

    const request = http.expectOne('https://astra.test/api/v1/jarvis/tts');
    expect(request.request.headers.get('Authorization')).toBe('Bearer ast_test_token');
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['mp3-bytes'], { type: 'audio/mpeg' }));

    const result = await pending;
    expect(result.url).toMatch(/^blob:/);
    expect(result.failure).toBeUndefined();
    if (result.url) URL.revokeObjectURL(result.url);
  });

  it('reports a safe Fish Audio failure instead of silently dropping voice output', async () => {
    const pending = service.fetchSpeechAudio('hello');
    const request = http.expectOne('https://astra.test/api/v1/jarvis/tts');
    request.flush({ error: 'Fish Audio is unavailable.' }, { status: 503, statusText: 'Service Unavailable' });

    await expect(pending).resolves.toEqual({
      url: null,
      failure: 'Fish Audio is unavailable.',
    });
  });

  it('fails clearly when no identity is configured', async () => {
    window.__ASTRA_RUNTIME_CONFIG__ = {
      apiBaseUrl: 'https://astra.test/api/v1',
      userUeid: '',
      sessionToken: '',
    };

    await expect(
      firstValueFrom(
        service.submitTurn({ agent: 'JARVIS', message: 'hello' }),
      ),
    ).rejects.toThrow('ASTRA web identity is not configured');
    http.expectNone('https://astra.test/api/v1/jarvis/turns');
  });
});
