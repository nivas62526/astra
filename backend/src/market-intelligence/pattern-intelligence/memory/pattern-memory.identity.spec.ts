import {
  derivePatternMemoryIdentity,
  PatternMemoryIdentityError,
} from './pattern-memory.identity';
import { createPatternObservationFixture } from './pattern-memory.fixture';

function identityFor(
  overrides: Parameters<typeof createPatternObservationFixture>[0] = {},
) {
  return derivePatternMemoryIdentity(createPatternObservationFixture(overrides));
}

describe('006C-3 Deterministic pattern-memory identity', () => {
  describe('stability across replays', () => {
    it('produces identical hash for logically equivalent observations', () => {
      const first = identityFor({
        identity: {
          ...createPatternObservationFixture().identity,
          symbol: ' reliance ',
          exchange: 'nse',
          source: 'FIXTURE.MARKET',
          timestamp: '2026-10-04T15:45:00+05:30',
        },
      });
      const second = identityFor();

      expect(first.identityHash).toBe(second.identityHash);
      expect(first.observationId).toBe(second.observationId);
      expect(first.observationKey).toBe(second.observationKey);
    });

    it('is stable across 1000 replays of the same input', () => {
      const base = identityFor();
      for (let i = 0; i < 1000; i++) {
        expect(identityFor().identityHash).toBe(base.identityHash);
      }
    });

    it('produces a valid v5-style UUID for the Qdrant point ID', () => {
      const { qdrantPointId } = identityFor();
      expect(qdrantPointId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    });

    it('PMEM- prefix is present on observationId', () => {
      expect(identityFor().observationId).toMatch(/^PMEM-[0-9a-f]{64}$/);
    });

    it('PMK- prefix is present on observationKey', () => {
      expect(identityFor().observationKey).toMatch(/^PMK-[0-9a-f]{64}$/);
    });

    it('canonicalJson contains the identity version sentinel', () => {
      const { canonicalJson } = identityFor();
      expect(canonicalJson).toContain('identityVersion');
      expect(canonicalJson).toContain('006C-IDENTITY-1');
    });
  });

  describe('field sensitivity', () => {
    it.each([
      ['timestamp', '2026-10-04T10:20:00.000Z'],
      ['symbol', 'TCS'],
      ['exchange', 'BSE'],
      ['assetType', 'INDEX'],
      ['currency', 'USD'],
      ['timeframe', '15M'],
      ['source', 'another.source'],
    ])('changes hash when %s changes', (field, value) => {
      const base = identityFor();
      const changed = identityFor({
        identity: {
          ...createPatternObservationFixture().identity,
          [field]: value,
        },
      });

      expect(changed.identityHash).not.toBe(base.identityHash);
    });

    it('changes hash when contractVersion changes', () => {
      const base = identityFor();
      const changed = identityFor({ contractVersion: '006A-2.0' as any });
      expect(changed.identityHash).not.toBe(base.identityHash);
    });

    it('changes hash when snapshotVersion changes', () => {
      const base = identityFor();
      const changed = identityFor({
        metadata: {
          ...createPatternObservationFixture().metadata,
          snapshotVersion: '006B-SNAPSHOT-2' as any,
        },
      });
      expect(changed.identityHash).not.toBe(base.identityHash);
    });

    it('changes hash when vectorVersion changes', () => {
      const base = identityFor();
      const changed = identityFor({
        metadata: {
          ...createPatternObservationFixture().metadata,
          vectorVersion: '006A-VECTOR-2' as any,
        },
      });
      expect(changed.identityHash).not.toBe(base.identityHash);
    });

    it('changes hash when featureVocabularyVersion changes', () => {
      const base = identityFor();
      const changed = identityFor({
        metadata: {
          ...createPatternObservationFixture().metadata,
          featureVocabularyVersion: '006B-FEATURE-REGISTRY-2',
        },
      });
      expect(changed.identityHash).not.toBe(base.identityHash);
    });

    it('1-ms timestamp difference changes the hash', () => {
      const base = identityFor();
      const shifted = identityFor({
        identity: {
          ...createPatternObservationFixture().identity,
          timestamp: '2026-10-04T10:15:00.001Z',
        },
      });
      expect(shifted.identityHash).not.toBe(base.identityHash);
    });
  });

  describe('canonical field ordering', () => {
    it('canonical fields appear in a fixed deterministic order in JSON', () => {
      const { canonicalJson } = identityFor();
      const parsed = JSON.parse(canonicalJson);
      const keys = Object.keys(parsed);
      expect(keys[0]).toBe('identityVersion');
      expect(keys).toEqual([
        'identityVersion',
        'symbol',
        'exchange',
        'assetType',
        'currency',
        'timeframe',
        'timestamp',
        'source',
        'contractVersion',
        'snapshotVersion',
        'vectorVersion',
        'featureVocabularyVersion',
        'memoryContractVersion',
        'memorySchemaVersion',
        'memoryVectorVersion',
      ]);
    });

    it('two logically-identical observations produce the same canonical JSON', () => {
      const a = identityFor({
        identity: { ...createPatternObservationFixture().identity, symbol: 'reliance' },
      });
      const b = identityFor({
        identity: { ...createPatternObservationFixture().identity, symbol: 'RELIANCE' },
      });
      expect(a.canonicalJson).toBe(b.canonicalJson);
    });
  });

  describe('timestamp canonicalisation', () => {
    it('IST offset and UTC produce the same hash for the same moment', () => {
      const utc = identityFor({
        identity: {
          ...createPatternObservationFixture().identity,
          timestamp: '2026-10-04T10:15:00.000Z',
        },
      });
      const ist = identityFor({
        identity: {
          ...createPatternObservationFixture().identity,
          timestamp: '2026-10-04T15:45:00.000+05:30',
        },
      });
      expect(utc.identityHash).toBe(ist.identityHash);
    });

    it('timestamp is stored as UTC ISO-8601 in the canonical form', () => {
      const { canonical } = identityFor({
        identity: {
          ...createPatternObservationFixture().identity,
          timestamp: '2026-10-04T15:45:00.000+05:30',
        },
      });
      expect(canonical.timestamp).toBe('2026-10-04T10:15:00.000Z');
    });
  });

  describe('version fields baked into canonical representation', () => {
    it('memory contract constants appear in the canonical object', () => {
      const { canonical } = identityFor();
      expect(canonical.memoryContractVersion).toBe('006C-1.0');
      expect(canonical.memorySchemaVersion).toBe('006C-SCHEMA-1');
      expect(canonical.memoryVectorVersion).toBe('006C-VECTOR-1');
    });

    it('single-character change in any version field produces a unique hash', () => {
      const base = identityFor();
      const variants = [
        identityFor({ contractVersion: '006A-1.0X' as any }),
        identityFor({
          metadata: { ...createPatternObservationFixture().metadata, snapshotVersion: '006B-SNAPSHOT-1X' as any },
        }),
        identityFor({
          metadata: { ...createPatternObservationFixture().metadata, vectorVersion: '006A-VECTOR-1X' as any },
        }),
        identityFor({
          metadata: {
            ...createPatternObservationFixture().metadata,
            featureVocabularyVersion: '006B-FEATURE-REGISTRY-1X',
          },
        }),
      ];

      for (const variant of variants) {
        expect(variant.identityHash).not.toBe(base.identityHash);
      }
    });
  });

  describe('security � malformed and adversarial inputs', () => {
    it.each([
      ['SQL-injection fragment', 'RELIANCE;DROP TABLE'],
      ['path traversal', '../../../etc/passwd'],
      ['empty string', ''],
      ['too long (65+ chars)', 'A'.repeat(65)],
      ['leading dash', '-RELIANCE'],
      ['contains pipe', 'RELI|ANCE'],
    ])('rejects symbol: %s', (_label, symbol) => {
      const bad = createPatternObservationFixture({
        identity: { ...createPatternObservationFixture().identity, symbol },
      });
      expect(() => derivePatternMemoryIdentity(bad)).toThrow(PatternMemoryIdentityError);
    });

    it.each([
      ['injection', 'fixture.market; DROP TABLE'],
      ['too long (65+ chars)', 'a'.repeat(65)],
    ])('rejects source: %s', (_label, source) => {
      const bad = createPatternObservationFixture({
        identity: { ...createPatternObservationFixture().identity, source },
      });
      expect(() => derivePatternMemoryIdentity(bad)).toThrow(PatternMemoryIdentityError);
    });

    it('rejects an invalid ISO-8601 timestamp', () => {
      const bad = createPatternObservationFixture({
        identity: { ...createPatternObservationFixture().identity, timestamp: 'not-a-date' },
      });
      expect(() => derivePatternMemoryIdentity(bad)).toThrow(PatternMemoryIdentityError);
    });

    it('rejects an empty contractVersion', () => {
      const bad = createPatternObservationFixture({ contractVersion: '' as any });
      expect(() => derivePatternMemoryIdentity(bad)).toThrow(PatternMemoryIdentityError);
    });

    it('rejects a version string over 100 characters', () => {
      const bad = createPatternObservationFixture({ contractVersion: 'V'.repeat(101) as any });
      expect(() => derivePatternMemoryIdentity(bad)).toThrow(PatternMemoryIdentityError);
    });

    it('rejects a currency that is not 3-8 uppercase alpha chars', () => {
      const bad = createPatternObservationFixture({
        identity: { ...createPatternObservationFixture().identity, currency: 'in' },
      });
      expect(() => derivePatternMemoryIdentity(bad)).toThrow(PatternMemoryIdentityError);
    });
  });

  describe('Qdrant point-ID derivation', () => {
    it('same observation always produces the same Qdrant UUID', () => {
      expect(identityFor().qdrantPointId).toBe(identityFor().qdrantPointId);
    });

    it('different observations produce different Qdrant UUIDs', () => {
      const a = identityFor();
      const b = identityFor({
        identity: { ...createPatternObservationFixture().identity, symbol: 'TCS' },
      });
      expect(a.qdrantPointId).not.toBe(b.qdrantPointId);
    });

    it('Qdrant UUID variant bits are correct (8, 9, a, or b)', () => {
      const { qdrantPointId } = identityFor();
      const variantChar = qdrantPointId.split('-')[3][0];
      expect(['8', '9', 'a', 'b']).toContain(variantChar);
    });

    it('Qdrant UUID version nibble is 5', () => {
      const { qdrantPointId } = identityFor();
      expect(qdrantPointId.split('-')[2][0]).toBe('5');
    });
  });
});

