import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  let service: MetricsService;

  beforeEach(() => {
    service = new MetricsService();
  });

  it('should start with no request metrics', () => {
    const snapshot = service.snapshot();

    expect(snapshot.requests).toEqual([]);
    expect(snapshot.generatedAt).toBeDefined();
  });

  it('should record a request metric', () => {
    service.recordRequest(
      'GET',
      '/api/v1/health',
      200,
      100,
    );

    const snapshot = service.snapshot();

    expect(snapshot.requests).toHaveLength(1);
    expect(snapshot.requests[0]).toEqual({
      key: 'GET /api/v1/health 200',
      count: 1,
      averageDurationMs: 100,
    });
  });

  it('should aggregate multiple requests', () => {
    service.recordRequest('GET', '/api/v1/health', 200, 100);
    service.recordRequest('GET', '/api/v1/health', 200, 200);
    service.recordRequest('GET', '/api/v1/health', 200, 300);

    const snapshot = service.snapshot();

    expect(snapshot.requests[0].count).toBe(3);
    expect(snapshot.requests[0].averageDurationMs).toBe(200);
  });

  it('should keep different status codes as separate metrics', () => {
    service.recordRequest('GET', '/api/v1/health', 200, 50);
    service.recordRequest('GET', '/api/v1/health', 503, 150);

    const snapshot = service.snapshot();

    expect(snapshot.requests).toHaveLength(2);
  });
});
