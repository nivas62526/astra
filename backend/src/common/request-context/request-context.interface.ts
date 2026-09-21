export interface AstraRequestContext {
  requestId: string;
  traceId: string;
  timestamp: string;
  method: string;
  path: string;
  actorUeid?: string;
}
