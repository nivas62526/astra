// Automation task type registry. These are the only desktop actions that have
// an implemented client handler and may be requested through the public API.
//
// Do not add a free-form action type here. A new action needs a reviewed,
// parameter-validating desktop handler, an explicit confirmation policy, and
// focused regression coverage before it is exposed.
export const AUTOMATION_ACTION_TYPES = [
  'OPEN_APPLICATION',
  'CREATE_REMINDER',
  'LOCK_SCREEN',
  'TAKE_SCREENSHOT',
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
