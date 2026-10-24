/**
 * desktop-channel.types.ts
 *
 * All WebSocket message envelopes for the desktop push channel.
 *
 * Inbound  (desktop → backend): REGISTER, EXECUTION_REPORT
 * Outbound (backend → desktop): DISPATCH, ERROR
 *
 * Every message has:
 *   type       — discriminant string (see WsMessageType)
 *   correlationId — echoed back in replies so the desktop can match responses
 */

// ─── Message type discriminants ─────────────────────────────────────────────

export const WS_MESSAGE_TYPE = {
  // Desktop → backend
  REGISTER: 'REGISTER',
  EXECUTION_REPORT: 'EXECUTION_REPORT',

  // Backend → desktop
  DISPATCH: 'DISPATCH',
  DISPATCH_ACK: 'DISPATCH_ACK',
  ERROR: 'ERROR',
} as const;

export type WsMessageType = (typeof WS_MESSAGE_TYPE)[keyof typeof WS_MESSAGE_TYPE];

// ─── Base envelope ───────────────────────────────────────────────────────────

export interface WsEnvelope<T = unknown> {
  /** Discriminant — one of WsMessageType. */
  type: WsMessageType;
  /** Client-supplied ID echoed back in replies. Optional but recommended. */
  correlationId?: string;
  /** Message payload. */
  payload: T;
}

// ─── Inbound: REGISTER ──────────────────────────────────────────────────────

/**
 * Sent by the desktop agent immediately after connecting.
 * The backend authenticates the supplied actorUeid and records the session.
 *
 * Security: only explicitly registered action types in AUTOMATION_ACTION_TYPES
 * will ever be dispatched to this device. Connecting does NOT grant new permissions.
 */
export interface RegisterPayload {
  /** ASTRA user UEID — used to verify identity and look up permissions. */
  actorUeid: string;
  /**
   * The device's own UEID, previously registered via the Jarvis device API.
   * Tasks can be targeted specifically to this device via targetDeviceUeid.
   */
  deviceUeid: string;
  /**
   * Subset of AUTOMATION_ACTION_TYPES this device is ready to handle.
   * The backend will only dispatch actions from this intersection.
   */
  supportedActions: string[];
}

// ─── Inbound: EXECUTION_REPORT ──────────────────────────────────────────────

export interface ExecutionReportPayload {
  /** The task UEID this report is for. */
  taskUeid: string;
  /** The execution record UEID. */
  executionUeid: string;
  /** Whether the action succeeded on the device. */
  success: boolean;
  /** Machine-readable output from the action. */
  output?: Record<string, unknown>;
  /** Human-readable failure description if success is false. */
  failureReason?: string;
  /** Short error code (e.g. 'PERMISSION_DENIED', 'APP_NOT_FOUND'). */
  errorCode?: string;
}

// ─── Outbound: DISPATCH ─────────────────────────────────────────────────────

export interface DispatchPayload {
  /** The task to execute. */
  taskUeid: string;
  /** Specific execution record the desktop must report against. */
  executionUeid: string;
  /** The action the desktop should perform. */
  actionType: string;
  /** Action parameters — only safe, validated values from the approved task. */
  parameters: Record<string, unknown>;
  /**
   * Deadline by which the desktop must send an EXECUTION_REPORT.
   * Expressed as an ISO 8601 string. The backend independently enforces this.
   */
  deadline: string;
}

// ─── Outbound: DISPATCH_ACK ─────────────────────────────────────────────────

export interface DispatchAckPayload {
  /** Identifies which protocol operation the backend acknowledged. */
  status: 'REGISTERED' | 'DISPATCHED' | 'REPORT_ACCEPTED';
  /** Present for a successful desktop registration. */
  deviceUeid?: string;
  /** Present for task-dispatch and report acknowledgements where applicable. */
  taskUeid?: string;
  executionUeid?: string;
}

// ─── Outbound: ERROR ────────────────────────────────────────────────────────

export interface WsErrorPayload {
  code: string;
  message: string;
}

// ─── Session record (in-memory) ─────────────────────────────────────────────

export interface DesktopSession {
  /** Socket ID assigned at connection time. */
  socketId: string;
  /** ASTRA user UEID, verified on REGISTER. */
  actorUeid: string;
  /** JarvisDevice UEID, verified on REGISTER. */
  deviceUeid: string;
  /** Actions this session declared support for (filtered to known types). */
  supportedActions: Set<string>;
  /** Timestamp of the last received message (heartbeat / liveness). */
  lastSeenAt: Date;
  /** Execution UEIDs currently awaiting a report, mapped to their deadline. */
  pendingExecutions: Map<string, Date>;
}

// ─── Dispatch options (internal service call) ────────────────────────────────

export interface DesktopDispatchOptions {
  taskUeid: string;
  executionUeid: string;
  actionType: string;
  parameters: Record<string, unknown>;
  /** Prefer this specific device. Falls back to any capable device for the actor. */
  targetDeviceUeid?: string;
  actorUeid: string;
  timeoutMs?: number;
}

export interface DesktopDispatchResult {
  dispatched: boolean;
  /** Socket ID the task was sent to, if dispatched. */
  socketId?: string;
  failureReason?: string;
}
