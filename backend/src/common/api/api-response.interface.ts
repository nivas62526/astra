export interface ApiMeta {
  requestId: string;
  traceId: string;
  timestamp: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorResponse {
  success: false;
  statusCode: number;
  message: string | string[];
  errorCode: string;
  requestId: string;
  traceId: string;
  timestamp: string;
}
