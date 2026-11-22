import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom, Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { getAstraWebRuntimeConfig } from '../runtime-config';

export type AstraAgent = 'JARVIS' | 'FRIDAY';

export interface JarvisMessage {
  ueid: string;
  role: string;
  content: string;
  createdAt?: string;
}

export interface JarvisAssistant {
  status: string;
  provider: string | null;
  message: JarvisMessage | null;
}

export interface JarvisTurnResponse {
  version: string;
  agent: AstraAgent;
  status: string;
  turnUeid: string;
  conversationUeid: string;
  userMessage: JarvisMessage;
  assistant: JarvisAssistant;
  limitations: string[];
}

export interface SubmitTurnRequest {
  agent?: AstraAgent;
  message: string;
  conversationUeid?: string;
  conversationTitle?: string;
  client?: string;
}

export interface SpeechAudioResult {
  url: string | null;
  failure?: string;
}

@Injectable({ providedIn: 'root' })
export class JarvisService {
  private readonly http = inject(HttpClient);

  private get runtimeConfig() {
    return getAstraWebRuntimeConfig();
  }

  private get authHeaders(): HttpHeaders {
    const { sessionToken, userUeid } = this.runtimeConfig;

    if (sessionToken) {
      return new HttpHeaders({ Authorization: `Bearer ${sessionToken}` });
    }

    if (userUeid) {
      return new HttpHeaders({ 'x-astra-user-ueid': userUeid });
    }

    throw new Error(
      'ASTRA web identity is not configured. Sign in or set userUeid in public/astra-runtime-config.js.',
    );
  }

  private get authenticatedHeaders(): HttpHeaders {
    return this.authHeaders.set('Content-Type', 'application/json');
  }

  submitTurn(req: SubmitTurnRequest): Observable<JarvisTurnResponse> {
    const body: Record<string, unknown> = {
      message: req.message,
      client: req.client ?? 'WEB',
      agent: req.agent ?? 'JARVIS',
    };
    if (req.conversationUeid) body['conversationUeid'] = req.conversationUeid;
    if (req.conversationTitle) body['conversationTitle'] = req.conversationTitle;

    let headers: HttpHeaders;
    let apiBaseUrl: string;
    try {
      headers = this.authenticatedHeaders;
      apiBaseUrl = this.runtimeConfig.apiBaseUrl;
    } catch (error) {
      return throwError(() => error);
    }

    return this.http
      .post<{ success: boolean; data: JarvisTurnResponse }>(`${apiBaseUrl}/jarvis/turns`, body, {
        headers,
      })
      .pipe(
        map((response) => {
          if (!response.success || !response.data) {
            throw new Error('ASTRA backend rejected the conversation turn.');
          }
          return response.data;
        }),
        catchError((err) => {
          const message =
            err?.error?.message ?? err?.message ?? 'Could not reach the ASTRA backend.';
          return throwError(() => new Error(message));
        }),
      );
  }

  async fetchSpeechAudio(text: string): Promise<SpeechAudioResult> {
    try {
      const { apiBaseUrl } = this.runtimeConfig;
      const audio = await firstValueFrom(
        this.http.post(
          `${apiBaseUrl}/jarvis/tts`,
          { text },
          {
            headers: this.authenticatedHeaders,
            responseType: 'blob',
          },
        ),
      );
      return audio.size > 0
        ? { url: URL.createObjectURL(audio) }
        : { url: null, failure: 'Fish Audio returned an empty audio response.' };
    } catch (error: unknown) {
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? (error as { status?: unknown }).status
          : undefined;
      const message =
        typeof error === 'object' && error !== null && 'error' in error
          ? (error as { error?: { error?: unknown; message?: unknown } }).error
          : undefined;
      const providerMessage =
        typeof message?.error === 'string'
          ? message.error
          : typeof message?.message === 'string'
            ? message.message
            : undefined;
      return {
        url: null,
        failure:
          providerMessage ||
          (typeof status === 'number'
            ? `Fish Audio endpoint returned HTTP ${status}.`
            : 'Fish Audio endpoint could not be reached.'),
      };
    }
  }

  async transcribeSpeech(audio: Blob, language?: string): Promise<string> {
    if (audio.size === 0) {
      throw new Error('No speech was captured. Please try again.');
    }

    const { apiBaseUrl } = this.runtimeConfig;
    const extension = audio.type.includes('ogg')
      ? 'ogg'
      : audio.type.includes('wav')
        ? 'wav'
        : audio.type.includes('mp4')
          ? 'm4a'
          : 'webm';
    const body = new FormData();
    body.append('audio', audio, `astra-voice.${extension}`);
    if (language) body.append('language', language);

    const response = await firstValueFrom(
      this.http.post<{
        success: boolean;
        data?: { text?: string };
      }>(`${apiBaseUrl}/jarvis/transcriptions`, body, {
        headers: this.authHeaders,
      }),
    );
    const text = response.success ? response.data?.text?.trim() : '';
    if (!text) {
      throw new Error('ASTRA could not transcribe that recording. Please try again.');
    }
    return text;
  }

  checkHealth(): Observable<{ status: string; services: Record<string, string> }> {
    const { apiBaseUrl } = this.runtimeConfig;
    return this.http
      .get<{ success: boolean; data: { status: string; services: Record<string, string> } }>(
        `${apiBaseUrl}/health`,
      )
      .pipe(
        map((r) => r.data),
        catchError(() => throwError(() => new Error('ASTRA health check failed.'))),
      );
  }
}
