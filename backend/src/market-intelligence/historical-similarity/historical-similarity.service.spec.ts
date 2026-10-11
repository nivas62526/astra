import { createPatternObservationFixture } from '../pattern-intelligence/memory/pattern-memory.fixture';
import { HistoricalPatternSimilarityService } from '../pattern-intelligence/similarity/historical-pattern-similarity.service';
import { HistoricalSimilarityIntelligenceService } from './historical-similarity.service';

describe('HistoricalSimilarityIntelligenceService', () => {
  const snapshot = createPatternObservationFixture({
    identity: {
      symbol: 'NIFTY',
      exchange: 'NSE',
      assetType: 'INDEX',
      currency: 'INR',
      timeframe: '5M',
      timestamp: '2026-10-11T09:00:00.000Z',
      source: 'test',
    } as never,
  });
  const context = {
    availability: 'AVAILABLE',
    snapshot: {
      instrument: {
        symbol: 'NIFTY',
        exchange: 'NSE',
        assetType: 'INDEX',
        currency: 'INR',
      },
      analysisAt: '2026-10-11T10:00:00.000Z',
    },
  } as never;
  const sourceResult = (overrides: Record<string, unknown> = {}) => ({
    success: true,
    status: 'SUCCESS',
    similarityId: 'similarity-1',
    requestId: 'request-1',
    timestamp: '2026-10-11T10:00:00.000Z',
    failures: [],
    latency: {},
    evidence: {
      provenance: '{"source":"HISTORICAL_PATTERN_MEMORY"}',
      outcomeDistribution: { meanReturn: null },
      matches: [
        {
          observationId: 'historic-1',
          observationKey: 'key',
          identityHash: 'hash',
          rank: 1,
          observedAt: '2025-01-01T10:00:00.000Z',
          storedAt: '2025-01-01T10:05:00.000Z',
          score: { finalSimilarity: 0.91 },
          observation: createPatternObservationFixture({
            identity: {
              ...snapshot.identity,
              timestamp: '2025-01-01T10:00:00.000Z',
            } as never,
          }),
        },
      ],
    },
    ...overrides,
  });
  const service = (result = sourceResult()) =>
    new HistoricalSimilarityIntelligenceService({
      findSimilar: jest.fn().mockResolvedValue(result),
    } as unknown as HistoricalPatternSimilarityService);

  it('reuses 006I matching and exposes deterministic per-feature comparisons', async () => {
    const result = await service().analyze({
      context,
      input: { snapshot },
      requestId: 'request-1',
    });

    expect(result).toMatchObject({
      availability: 'AVAILABLE',
      matches: [
        expect.objectContaining({
          observationId: 'historic-1',
          similarity: 0.91,
        }),
      ],
    });
    expect(
      result.matches[0].featureComparisons.every(
        (item) => item.relation === 'SIMILAR',
      ),
    ).toBe(true);
    expect(result.matches[0].recordedOutcome).toBeNull();
    expect(result.warnings).toContain(
      'No future historical outcome was used as an input feature or implied as a prediction.',
    );
  });

  it('highlights materially different features instead of forcing equivalence', async () => {
    const historical = createPatternObservationFixture({
      featureVector: {
        ...snapshot.featureVector,
        values: snapshot.featureVector.values.map((value, index) =>
          index === 0 ? 1 - value : value,
        ),
      },
    });
    const result = await service(
      sourceResult({
        evidence: {
          provenance: '{}',
          outcomeDistribution: { meanReturn: null },
          matches: [
            {
              observationId: 'historic-1',
              identityHash: 'hash',
              rank: 1,
              observedAt: '2025-01-01T10:00:00.000Z',
              score: { finalSimilarity: 0.8 },
              observation: historical,
            },
          ],
        },
      }),
    ).analyze({ context, input: { snapshot }, requestId: 'request-1' });

    expect(result.matches[0].featureComparisons[0].relation).toBe('DIFFERENT');
  });

  it('does not fabricate a current vector when the validated snapshot is absent', async () => {
    const result = await service().analyze({ context, requestId: 'request-1' });

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.excludedCandidates[0].code).toBe('CURRENT_SNAPSHOT_MISSING');
  });

  it('rejects unknown instrument mapping before retrieval', async () => {
    const result = await service().analyze({
      context: {
        ...context,
        snapshot: {
          ...context.snapshot,
          instrument: { ...context.snapshot.instrument, symbol: 'OTHER' },
        },
      },
      input: { snapshot },
      requestId: 'request-1',
    });

    expect(result.excludedCandidates[0].code).toBe('INSTRUMENT_MISMATCH');
  });

  it('preserves no-history and retrieval-unavailable states without false matches', async () => {
    const noHistory = await service(
      sourceResult({ success: true, status: 'NO_HISTORY', evidence: null }),
    ).analyze({ context, input: { snapshot }, requestId: 'request-1' });
    const unavailable = await service(
      sourceResult({
        success: false,
        status: 'UNAVAILABLE',
        evidence: null,
        failures: [{ code: 'QDRANT_UNAVAILABLE', message: 'Index offline' }],
      }),
    ).analyze({ context, input: { snapshot }, requestId: 'request-1' });

    expect(noHistory).toMatchObject({ availability: 'PARTIAL', matches: [] });
    expect(noHistory.warnings).toContain(
      'No compatible historical records were found.',
    );
    expect(unavailable).toMatchObject({
      availability: 'UNAVAILABLE',
      matches: [],
    });
    expect(unavailable.excludedCandidates[0].code).toBe('QDRANT_UNAVAILABLE');
  });

  it('passes strict compatibility filters and never derives outcome features', async () => {
    const engine = {
      findSimilar: jest.fn().mockResolvedValue(sourceResult()),
    } as unknown as HistoricalPatternSimilarityService;
    await new HistoricalSimilarityIntelligenceService(engine).analyze({
      context,
      input: { snapshot, candidateLimit: 20, finalLimit: 5 },
      requestId: 'request-1',
    });

    expect((engine.findSimilar as jest.Mock).mock.calls[0][0]).toMatchObject({
      filters: { symbol: 'NIFTY', timeframe: '5M', requireValidQuality: true },
      candidateLimit: 20,
      finalLimit: 5,
    });
  });
});
