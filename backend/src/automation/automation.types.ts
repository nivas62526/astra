// Automation task type registry — extend this list when new action types are approved.
// IMPORTANT: adding a type here does not enable execution; the WorkflowExecutorService
// must register an explicit handler for the new type before it can run.
export const AUTOMATION_ACTION_TYPES = [
  'OPEN_APPLICATION',
  'CREATE_REMINDER',
  'SEND_MESSAGE',
  'LOCK_SCREEN',
  'TAKE_SCREENSHOT',
  'CUSTOM',
] as const;

export type AutomationActionType = (typeof AUTOMATION_ACTION_TYPES)[number];

export const AUTOMATION_TASK_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'EXECUTING',
  'COMPLETED',
  'FAILED',
  'CANCELLATION_REQUESTED',
  'CANCELLED',
] as const;

export type AutomationTaskStatus = (typeof AUTOMATION_TASK_STATUSES)[number];

export const TERMINAL_STATUSES: ReadonlySet<AutomationTaskStatus> = new Set([
  'COMPLETED',
  'FAILED',
  'REJECTED',
  'CANCELLED',
]);
