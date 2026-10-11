import {
  PATTERN_FEATURE_SCHEMA,
  PatternFeatureVectorError,
  assertNormalizedPatternFeatureVector,
  clampUnit,
  createPatternFeatureVector,
  isNormalizedPatternFeatureVector,
  normalizeToUnitRange,
  validatePatternFeatureVector,
} from './pattern-feature.schema';

import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PatternFeatureVector,
} from './pattern-feature.types';

describe('ASTRA 006A Pattern Feature Contract', () => {
  const vector = (
    values: number[],
    names = values.map(
      (_, index) => `feature_${index}`,
    ),
  ): PatternFeatureVector => ({
    version:
      PATTERN_FEATURE_VECTOR_VERSION,
    names,
    values,
    availability: values.map(
      () => 'AVAILABLE',
    ),
  });

  describe('frozen constants', () => {
    it('freezes the 006A contract version', () => {
      expect(
        PATTERN_FEATURE_CONTRACT_VERSION,
      ).toBe('006A-1.0');
    });

    it('freezes normalized vector boundaries', () => {
      expect(
        PATTERN_FEATURE_SCHEMA.normalizedMinimum,
      ).toBe(0);

      expect(
        PATTERN_FEATURE_SCHEMA.normalizedMaximum,
      ).toBe(1);

      expect(
        Object.isFrozen(
          PATTERN_FEATURE_SCHEMA,
        ),
      ).toBe(true);
    });
  });

  describe('validation', () => {
    it('accepts a valid vector including both boundaries', () => {
      expect(
        isNormalizedPatternFeatureVector(
          vector([
            0,
            0.25,
            0.5,
            0.75,
            1,
          ]),
        ),
      ).toBe(true);
    });

    it('rejects mismatched names and values', () => {
      const result =
        validatePatternFeatureVector(
          vector(
            [0.2, 0.8],
            ['trend'],
          ),
        );

      expect(
        result.issues.map(
          (issue) => issue.code,
        ),
      ).toContain(
        'LENGTH_MISMATCH',
      );
    });

    it('rejects an empty vector', () => {
      const result =
        validatePatternFeatureVector(
          vector([]),
        );

      expect(
        result.issues.map(
          (issue) => issue.code,
        ),
      ).toContain(
        'EMPTY_VECTOR',
      );
    });

    it('rejects values outside [0, 1]', () => {
      expect(
        validatePatternFeatureVector(
          vector([-0.01]),
        ).issues.map(
          (issue) => issue.code,
        ),
      ).toContain('OUT_OF_RANGE');

      expect(
        validatePatternFeatureVector(
          vector([1.01]),
        ).issues.map(
          (issue) => issue.code,
        ),
      ).toContain('OUT_OF_RANGE');
    });

    it('rejects NaN and Infinity', () => {
      for (
        const value of [
          Number.NaN,
          Number.POSITIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
        ]
      ) {
        expect(
          validatePatternFeatureVector(
            vector([value]),
          ).issues.map(
            (issue) => issue.code,
          ),
        ).toContain(
          'NON_FINITE_VALUE',
        );
      }
    });

    it('rejects empty and duplicate names', () => {
      expect(
        validatePatternFeatureVector(
          vector([0.1], ['   ']),
        ).issues.map(
          (issue) => issue.code,
        ),
      ).toContain('EMPTY_NAME');

      expect(
        validatePatternFeatureVector(
          vector(
            [0.1, 0.2],
            ['a', 'a'],
          ),
        ).issues.map(
          (issue) => issue.code,
        ),
      ).toContain(
        'DUPLICATE_NAME',
      );
    });

    it('rejects availability length mismatches', () => {
      const result =
        validatePatternFeatureVector({
          version:
            PATTERN_FEATURE_VECTOR_VERSION,
          names: ['feature_0', 'feature_1'],
          values: [0.2, 0.8],
          availability: ['AVAILABLE'],
        });

      expect(
        result.issues.map(
          (issue) => issue.code,
        ),
      ).toContain(
        'LENGTH_MISMATCH',
      );
    });

    it('rejects invalid availability states', () => {
      const result =
        validatePatternFeatureVector({
          version:
            PATTERN_FEATURE_VECTOR_VERSION,
          names: ['feature_0'],
          values: [0.5],
          availability: [
            'UNKNOWN' as PatternFeatureVector['availability'][number],
          ],
        });

      expect(
        result.issues.map(
          (issue) => issue.code,
        ),
      ).toContain(
        'INVALID_FIELD',
      );
    });
    it('rejects an incompatible vector version', () => {
      expect(
        isNormalizedPatternFeatureVector({
          version:
            'wrong-version' as typeof PATTERN_FEATURE_VECTOR_VERSION,
          names: ['feature'],
          values: [0.5],
          availability: ['AVAILABLE'],
        }),
      ).toBe(false);
    });

    it('reports multiple independent issues', () => {
      const result =
        validatePatternFeatureVector({
          version:
            'wrong-version' as typeof PATTERN_FEATURE_VECTOR_VERSION,
          names: ['duplicate', 'duplicate'],
          values: [-1, Number.NaN],
          availability: [
            'AVAILABLE',
            'AVAILABLE',
          ],
        });

      expect(
        result.issues.map(
          (issue) => issue.code,
        ),
      ).toEqual(
        expect.arrayContaining([
          'VERSION_MISMATCH',
          'DUPLICATE_NAME',
          'OUT_OF_RANGE',
          'NON_FINITE_VALUE',
        ]),
      );
    });
  });

  describe('assertion', () => {
    it('throws a typed error carrying validation issues', () => {
      let caught: unknown;

      try {
        assertNormalizedPatternFeatureVector(
          vector([1.5]),
        );
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(
        PatternFeatureVectorError,
      );

      expect(
        (caught as PatternFeatureVectorError)
          .issues[0].code,
      ).toBe('OUT_OF_RANGE');
    });

    it('does not throw for a valid vector', () => {
      expect(() =>
        assertNormalizedPatternFeatureVector(
          vector([0.5]),
        ),
      ).not.toThrow();
    });
  });

  describe('normalization helpers', () => {
    it('clampUnit clamps and neutralizes non-finite input', () => {
      expect(clampUnit(-5)).toBe(0);
      expect(clampUnit(5)).toBe(1);
      expect(clampUnit(0.4)).toBe(0.4);
      expect(clampUnit(Number.NaN)).toBe(0);
    });

    it('normalizeToUnitRange scales and guards invalid ranges', () => {
      expect(
        normalizeToUnitRange(
          50,
          0,
          100,
        ),
      ).toBe(0.5);

      expect(
        normalizeToUnitRange(
          150,
          0,
          100,
        ),
      ).toBe(1);

      expect(
        normalizeToUnitRange(
          -10,
          0,
          100,
        ),
      ).toBe(0);

      expect(
        normalizeToUnitRange(
          5,
          10,
          10,
        ),
      ).toBe(0);

      expect(
        normalizeToUnitRange(
          Number.NaN,
          0,
          1,
        ),
      ).toBe(0);
    });

    it('creates an ordered immutable vector', () => {
      const built =
        createPatternFeatureVector([
          ['trend', 0.8],
          ['momentum', 0.2],
        ]);

      expect(built.names).toEqual([
        'trend',
        'momentum',
      ]);

      expect(built.values).toEqual([
        0.8,
        0.2,
      ]);

      expect(
        Object.isFrozen(built),
      ).toBe(true);

      expect(
        Object.isFrozen(built.names),
      ).toBe(true);

      expect(
        Object.isFrozen(built.values),
      ).toBe(true);
    });

    it('rejects invalid vector creation', () => {
      expect(() =>
        createPatternFeatureVector([
          ['x', 2],
        ]),
      ).toThrow(
        PatternFeatureVectorError,
      );

      expect(() =>
        createPatternFeatureVector([]),
      ).toThrow(
        PatternFeatureVectorError,
      );
    });
  });
});


