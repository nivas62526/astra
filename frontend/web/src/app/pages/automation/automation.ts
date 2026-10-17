import { Component, OnInit, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AutomationService,
  AutomationTask,
  AutomationTaskStatus,
  AutomationActionType,
  CreateTaskRequest,
} from '../../core/services/automation.service';

const TERMINAL: ReadonlySet<AutomationTaskStatus> = new Set([
  'COMPLETED', 'FAILED', 'REJECTED', 'CANCELLED',
]);

const ACTION_TYPES: AutomationActionType[] = [
  'OPEN_APPLICATION',
  'CREATE_REMINDER',
  'SEND_MESSAGE',
  'LOCK_SCREEN',
  'TAKE_SCREENSHOT',
  'CUSTOM',
];

@Component({
  selector: 'app-automation',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './automation.html',
  styleUrl: './automation.css',
})
export class AutomationPage implements OnInit {
  private readonly svc = inject(AutomationService);

  // Task list
  readonly tasks = signal<AutomationTask[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly statusFilter = signal<AutomationTaskStatus | ''>('');

  // New task form
  readonly showForm = signal(false);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);
  readonly actionTypes = ACTION_TYPES;

  newTask: CreateTaskRequest = {
    actionType: 'OPEN_APPLICATION',
    summary: '',
  };

  // Detail / status feedback
  readonly actionFeedback = signal<string | null>(null);

  ngOnInit(): void {
    this.loadTasks();
  }

  loadTasks(): void {
    this.loading.set(true);
    this.error.set(null);
    const status = this.statusFilter() || undefined;
    this.svc.listTasks(status as AutomationTaskStatus | undefined).subscribe({
      next: tasks => {
        this.tasks.set(tasks);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Could not load tasks. Verify the ASTRA backend is running.');
        this.loading.set(false);
      },
    });
  }

  applyFilter(status: string): void {
    this.statusFilter.set(status as AutomationTaskStatus | '');
    this.loadTasks();
  }

  submitTask(): void {
    if (!this.newTask.summary.trim()) {
      this.formError.set('A summary is required.');
      return;
    }
    this.submitting.set(true);
    this.formError.set(null);
    this.svc.createTask(this.newTask).subscribe({
      next: result => {
        this.submitting.set(false);
        this.showForm.set(false);
        this.actionFeedback.set(`Task ${result.taskUeid} created — awaiting approval.`);
        this.newTask = { actionType: 'OPEN_APPLICATION', summary: '' };
        this.loadTasks();
      },
      error: () => {
        this.submitting.set(false);
        this.formError.set('Failed to create task. Check permissions and try again.');
      },
    });
  }

  approve(task: AutomationTask): void {
    this.svc.approveTask(task.ueid).subscribe({
      next: r => {
        this.actionFeedback.set(`Task ${r.taskUeid} approved — executing.`);
        this.loadTasks();
      },
      error: () => this.actionFeedback.set('Approval failed. Verify backend status.'),
    });
  }

  reject(task: AutomationTask): void {
    const reason = prompt('Reason for rejection (optional):') ?? undefined;
    this.svc.rejectTask(task.ueid, reason).subscribe({
      next: r => {
        this.actionFeedback.set(`Task ${r.taskUeid} rejected.`);
        this.loadTasks();
      },
      error: () => this.actionFeedback.set('Rejection failed.'),
    });
  }

  cancel(task: AutomationTask): void {
    this.svc.cancelTask(task.ueid).subscribe({
      next: r => {
        this.actionFeedback.set(`Task ${r.taskUeid} cancellation requested.`);
        this.loadTasks();
      },
      error: () => this.actionFeedback.set('Cancellation failed.'),
    });
  }

  isTerminal(task: AutomationTask): boolean {
    return TERMINAL.has(task.status);
  }

  canApprove(task: AutomationTask): boolean {
    return task.status === 'PENDING_APPROVAL';
  }

  canCancel(task: AutomationTask): boolean {
    return !this.isTerminal(task);
  }

  statusClass(status: AutomationTaskStatus): string {
    const map: Record<AutomationTaskStatus, string> = {
      PENDING_APPROVAL: 'status-pending',
      APPROVED: 'status-approved',
      REJECTED: 'status-rejected',
      EXECUTING: 'status-executing',
      COMPLETED: 'status-completed',
      FAILED: 'status-failed',
      CANCELLATION_REQUESTED: 'status-cancelling',
      CANCELLED: 'status-cancelled',
    };
    return map[status] ?? '';
  }

  trackByUeid(_: number, task: AutomationTask): string {
    return task.ueid;
  }
}
