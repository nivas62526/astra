import { Injectable, inject } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Observable, throwError } from "rxjs";
import { catchError, map } from "rxjs/operators";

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

const API_BASE = "/api/v1";

@Injectable({ providedIn: "root" })
export class JarvisService {
  private readonly http = inject(HttpClient);

  submitTurn(req: SubmitTurnRequest): Observable<JarvisTurnResponse> {
    const body: Record<string, unknown> = {
      message: req.message,
      client: req.client ?? "WEB",
    };
    if (req.conversationUeid) body["conversationUeid"] = req.conversationUeid;
    if (req.conversationTitle) body["conversationTitle"] = req.conversationTitle;

    const headers: Record<string, string> = { "Content-Type": "application/json" };

    return this.http
      .post<{ success: boolean; data: JarvisTurnResponse }>(
        `${API_BASE}/jarvis/turns`,
        body,
        { headers: new HttpHeaders(headers) }
      )
      .pipe(
        map((response) => {
          if (!response.success || !response.data) {
            throw new Error("ASTRA backend rejected the conversation turn.");
          }
          return response.data;
        }),
        catchError((err) => {
          const message =
            err?.error?.message ??
            err?.message ??
            "Could not reach the ASTRA backend.";
          return throwError(() => new Error(message));
        })
      );
  }

  checkHealth(): Observable<{ status: string; services: Record<string, string> }> {
    return this.http
      .get<{ success: boolean; data: { status: string; services: Record<string, string> } }>(
        `${API_BASE}/health`
      )
      .pipe(
        map((r) => r.data),
        catchError(() =>
          throwError(() => new Error("ASTRA health check failed."))
        )
      );
  }
}
