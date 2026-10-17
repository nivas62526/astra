import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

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
  | 'OPEN_APPLICATION'
  | 'CREATE_REMINDER'
  | 'SEND_MESSAGE'
  | 'LOCK_SCREEN'
  | 'TAKE_SCREENSHOT'
  | 'CUSTOM';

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

const API_BASE = '/api/v1/automation/tasks';

@Injectable({ providedIn: 'root' })
export class AutomationService {
  private readonly http = inject(HttpClient);

  createTask(req: CreateTaskRequest): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    return this.http
      .post<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(API_BASE, req)
      .pipe(map(r => r.data));
  }

  listTasks(status?: AutomationTaskStatus): Observable<AutomationTask[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http
      .get<{ success: boolean; data: AutomationTask[] }>(API_BASE, { params })
      .pipe(map(r => r.data));
  }

  getTask(ueid: string): Observable<AutomationTask> {
    return this.http
      .get<{ success: boolean; data: AutomationTask }>(`${API_BASE}/${ueid}`)
      .pipe(map(r => r.data));
  }

  approveTask(ueid: string): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    return this.http
      .patch<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(`${API_BASE}/${ueid}/approve`, {})
      .pipe(map(r => r.data));
  }

  rejectTask(ueid: string, reason?: string): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    return this.http
      .patch<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(`${API_BASE}/${ueid}/reject`, { reason })
      .pipe(map(r => r.data));
  }

  cancelTask(ueid: string): Observable<{ taskUeid: string; status: AutomationTaskStatus }> {
    return this.http
      .delete<{ success: boolean; data: { taskUeid: string; status: AutomationTaskStatus } }>(`${API_BASE}/${ueid}/cancel`)
      .pipe(map(r => r.data));
  }
}
