export interface AstraDomainEvent<TPayload = Record<string, unknown>> {
  id: string;
  type: string;
  occurredAt: string;
  requestId?: string;
  traceId?: string;
  payload: TPayload;
}
