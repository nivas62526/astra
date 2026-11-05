import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom, Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { getAstraWebRuntimeConfig } from '../runtime-config';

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
  status: string;
  turnUeid: string;
  conversationUeid: string;
  userMessage: JarvisMessage;
  assistant: JarvisAssistant;
  limitations: string[];
}

export interface SubmitTurnRequest {
  message: string;
  conversationUeid?: string;
  conversationTitle?: string;
  client?: string;
}

@Injectable({ providedIn: 'root' })
export class JarvisService {
  private readonly http = inject(HttpClient);

  private get runtimeConfig() {
    return getAstraWebRuntimeConfig();
  }

  private get authenticatedHeaders(): HttpHeaders {
    const { userUeid } = this.runtimeConfig;
    if (!userUeid) {
      throw new Error(
        'ASTRA web identity is not configured. Set userUeid in public/astra-runtime-config.js.',
      );
    }
    return new HttpHeaders({
      'Content-Type': 'application/json',
      'x-astra-user-ueid': userUeid,
    });
  }

  submitTurn(req: SubmitTurnRequest): Observable<JarvisTurnResponse> {
    const body: Record<string, unknown> = {
      message: req.message,
      client: req.client ?? 'WEB',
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

  async fetchSpeechAudio(text: string): Promise<string | null> {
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
      return audio.size > 0 ? URL.createObjectURL(audio) : null;
    } catch {
      return null;
    }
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
