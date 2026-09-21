import { Injectable } from '@nestjs/common';

interface RequestMetric {
  count: number;
  totalDurationMs: number;
}

@Injectable()
export class MetricsService {
  private readonly requests = new Map<string, RequestMetric>();

  recordRequest(
    method: string,
    route: string,
    statusCode: number,
    durationMs: number,
  ): void {
    const key = `${method} ${route} ${statusCode}`;
    const current = this.requests.get(key) ?? { count: 0, totalDurationMs: 0 };

    current.count += 1;
    current.totalDurationMs += durationMs;
    this.requests.set(key, current);
  }

  snapshot() {
    return {
      generatedAt: new Date().toISOString(),
      requests: [...this.requests.entries()].map(([key, metric]) => ({
        key,
        count: metric.count,
        averageDurationMs:
          metric.count === 0 ? 0 : metric.totalDurationMs / metric.count,
      })),
    };
  }
}
