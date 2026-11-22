import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { map } from 'rxjs/operators';
import { getAstraWebRuntimeConfig } from '../runtime-config';

export type AutomationTaskStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLATION_REQUESTED'
  | 'CANCELLED';

export type AutomationActionType =
  'OPEN_APPLICATION' | 'CREATE_REMINDER' | 'LOCK_SCREEN' | 'TAKE_SCREENSHOT';

export interface AutomationTask {
  ueid: string;
  actionType: AutomationActionType;
  summary: string;
  status: AutomationTaskStatus;
  actorUeid: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectReason?: string;
  scheduledAt?: string;
  recurring: boolean;
  cronExpr?: string;
  failureReason?: string;
  targetDeviceUeid?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  executions: AutomationTaskExecution[];
}

export interface AutomationTaskExecution {
  ueid: string;
  attempt: number;
  status: string;
  deviceUeid?: string;
  progressNote?: string;
  failureReason?: string;
  errorCode?: string;
  startedAt: string;
  completedAt?: string;
}

export interface CreateTaskRequest {
  actionType: AutomationActionType;
  summary: string;
  parameters?: Record<string, unknown>;
  targetDeviceUeid?: string;
  scheduledAt?: string;
  recurring?: boolean;
  cronExpr?: string;
}

@Injectable({ providedIn: 'root' })
export class AutomationService {
  private readonly http = inject(HttpClient);

  private get requestConfig(): { apiBaseUrl: string; headers: HttpHeaders } {
    const { apiBaseUrl, sessionToken, userUeid } = getAstraWebRuntimeConfig();
    if (!sessionToken && !userUeid) {
      throw new Error(
        'ASTRA web identity is not configured. Set userUeid in public/astra-runtime-config.js.',
      );
    }
    return {
      apiBaseUrl,
      headers: sessionToken
        ? new HttpHeaders({ Authorization: `Bearer ${sessionToken}` })
        : new HttpHeaders({ 'x-astra-user-ueid': userUeid }),
    };
  }

  private failConfiguration<T>(error: unknown): Observable<T> {
    return throwError(() => error);
  }

  createTask(
    req: CreateTaskRequest,
  ): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    let config: { apiBaseUrl: string; headers: HttpHeaders };
    try {
      config = this.requestConfig;
    } catch (error) {
      return this.failConfiguration(error);
    }
    return this.http
      .post<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(
        `${config.apiBaseUrl}/automation/tasks`,
        req,
        { headers: config.headers },
      )
      .pipe(map((r) => r.data));
  }

  listTasks(status?: AutomationTaskStatus): Observable<AutomationTask[]> {
    let config: { apiBaseUrl: string; headers: HttpHeaders };
    try {
      config = this.requestConfig;
    } catch (error) {
      return this.failConfiguration(error);
    }
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http
      .get<{ success: boolean; data: AutomationTask[] }>(`${config.apiBaseUrl}/automation/tasks`, {
        params,
        headers: config.headers,
      })
      .pipe(map((r) => r.data));
  }

  getTask(ueid: string): Observable<AutomationTask> {
    let config: { apiBaseUrl: string; headers: HttpHeaders };
    try {
      config = this.requestConfig;
    } catch (error) {
      return this.failConfiguration(error);
    }
    return this.http
      .get<{ success: boolean; data: AutomationTask }>(
        `${config.apiBaseUrl}/automation/tasks/${ueid}`,
        { headers: config.headers },
      )
      .pipe(map((r) => r.data));
  }

  approveTask(ueid: string): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    let config: { apiBaseUrl: string; headers: HttpHeaders };
    try {
      config = this.requestConfig;
    } catch (error) {
      return this.failConfiguration(error);
    }
    return this.http
      .patch<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(
        `${config.apiBaseUrl}/automation/tasks/${ueid}/approve`,
        {},
        { headers: config.headers },
      )
      .pipe(map((r) => r.data));
  }

  rejectTask(
    ueid: string,
    reason?: string,
  ): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    let config: { apiBaseUrl: string; headers: HttpHeaders };
    try {
      config = this.requestConfig;
    } catch (error) {
      return this.failConfiguration(error);
    }
    return this.http
      .patch<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(
        `${config.apiBaseUrl}/automation/tasks/${ueid}/reject`,
        { reason },
        { headers: config.headers },
      )
      .pipe(map((r) => r.data));
  }

  cancelTask(ueid: string): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    let config: { apiBaseUrl: string; headers: HttpHeaders };
    try {
      config = this.requestConfig;
    } catch (error) {
      return this.failConfiguration(error);
    }
    return this.http
      .delete<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(
        `${config.apiBaseUrl}/automation/tasks/${ueid}/cancel`,
        { headers: config.headers },
      )
      .pipe(map((r) => r.data));
  }
}
