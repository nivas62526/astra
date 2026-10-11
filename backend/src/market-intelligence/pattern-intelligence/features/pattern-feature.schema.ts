import {
  PATTERN_FEATURE_VECTOR_VERSION,
  PatternFeatureAvailability,
  PatternFeatureVector,
} from './pattern-feature.types';

export const PATTERN_FEATURE_SCHEMA = Object.freeze({
  vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
  normalizedMinimum: 0,
  normalizedMaximum: 1,
} as const);

export type PatternValidationIssueCode =
  | 'VERSION_MISMATCH'
  | 'EMPTY_VECTOR'
  | 'LENGTH_MISMATCH'
  | 'EMPTY_NAME'
  | 'DUPLICATE_NAME'
  | 'NON_FINITE_VALUE'
  | 'OUT_OF_RANGE'
  | 'INVALID_FIELD'
  | 'LOOKAHEAD_LEAK';

export interface PatternValidationIssue {
  readonly code: PatternValidationIssueCode;
  readonly path: string;
  readonly message: string;
}

export interface PatternValidationResult {
  readonly valid: boolean;
  readonly issues: readonly PatternValidationIssue[];
}

export class PatternFeatureVectorError extends Error {
  constructor(
    public readonly issues: readonly PatternValidationIssue[],
  ) {
    const preview = issues
      .slice(0, 5)
      .map((issue) => `${issue.code}@${issue.path}`)
      .join(', ');

    const more =
      issues.length > 5
        ? ` (+${issues.length - 5} more)`
        : '';

    super(
      `Invalid ASTRA pattern feature vector: ${preview}${more}`,
    );

    this.name = 'PatternFeatureVectorError';
  }
}

/**
 * Collect every validation problem instead of stopping at the first one.
 */
export function validatePatternFeatureVector(
  vector: PatternFeatureVector,
): PatternValidationResult {
  const issues: PatternValidationIssue[] = [];

  const add = (
    code: PatternValidationIssueCode,
    path: string,
    message: string,
  ): void => {
    issues.push({ code, path, message });
  };

  if (vector.version !== PATTERN_FEATURE_SCHEMA.vectorVersion) {
    add(
      'VERSION_MISMATCH',
      'version',
      `Expected ${PATTERN_FEATURE_SCHEMA.vectorVersion}, received ${String(vector.version)}`,
    );
  }

  if (vector.values.length === 0) {
    add(
      'EMPTY_VECTOR',
      'values',
      'Feature vector must contain at least one feature',
    );
  }

  if (vector.names.length !== vector.values.length) {
    add(
      'LENGTH_MISMATCH',
      'names',
      `names (${vector.names.length}) and values (${vector.values.length}) differ in length`,
    );
  }

  if (!Array.isArray(vector.availability)) {
    add(
      'INVALID_FIELD',
      'availability',
      'availability must be an array of PatternFeatureAvailability values',
    );
  } else if (vector.availability.length !== vector.values.length) {
    add(
      'LENGTH_MISMATCH',
      'availability',
      `availability (${vector.availability.length}) and values (${vector.values.length}) differ in length`,
    );
  }

  const seen = new Set<string>();

  vector.names.forEach((name, index) => {
    const path = `names[${index}]`;

    if (
      typeof name !== 'string' ||
      name.trim() === ''
    ) {
      add(
        'EMPTY_NAME',
        path,
        'Feature name must be a non-empty string',
      );
      return;
    }

    if (seen.has(name)) {
      add(
        'DUPLICATE_NAME',
        path,
        `Duplicate feature name "${name}"`,
      );
      return;
    }

    seen.add(name);
  });

  if (Array.isArray(vector.availability)) {
    vector.availability.forEach((state, index) => {
      const path = `availability[${index}]`;

      if (
        state !== 'AVAILABLE' &&
        state !== 'MISSING' &&
        state !== 'INVALID'
      ) {
        add(
          'INVALID_FIELD',
          path,
          `Feature availability must be AVAILABLE, MISSING, or INVALID; received ${String(state)}`,
        );
      }
    });
  }

  vector.values.forEach((value, index) => {
    const path = `values[${index}]`;

    if (
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      add(
        'NON_FINITE_VALUE',
        path,
        'Feature value must be a finite number',
      );
      return;
    }

    if (
      value < PATTERN_FEATURE_SCHEMA.normalizedMinimum ||
      value > PATTERN_FEATURE_SCHEMA.normalizedMaximum
    ) {
      add(
        'OUT_OF_RANGE',
        path,
        `Value ${value} is outside [${PATTERN_FEATURE_SCHEMA.normalizedMinimum}, ${PATTERN_FEATURE_SCHEMA.normalizedMaximum}]`,
      );
    }
  });

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function isNormalizedPatternFeatureVector(
  vector: PatternFeatureVector,
): boolean {
  return validatePatternFeatureVector(vector).valid;
}

export function assertNormalizedPatternFeatureVector(
  vector: PatternFeatureVector,
): void {
  const result = validatePatternFeatureVector(vector);

  if (!result.valid) {
    throw new PatternFeatureVectorError(result.issues);
  }
}

/**
 * Clamp a finite value into [0, 1].
 *
 * Non-finite input becomes 0 so NaN/Infinity cannot enter
 * a normalized feature vector.
 */
export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(
    PATTERN_FEATURE_SCHEMA.normalizedMaximum,
    Math.max(
      PATTERN_FEATURE_SCHEMA.normalizedMinimum,
      value,
    ),
  );
}

/**
 * Min-max normalization into [0, 1].
 *
 * Degenerate ranges return 0.
 */
export function normalizeToUnitRange(
  value: number,
  min: number,
  max: number,
): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(min) ||
    !Number.isFinite(max)
  ) {
    return 0;
  }

  if (max <= min) {
    return 0;
  }

  return clampUnit(
    (value - min) / (max - min),
  );
}

/**
 * Builds a validated immutable feature vector.
 *
 * Ordered [name, value] pairs make feature ordering explicit.
 */
export function createPatternFeatureVector(
  entries: ReadonlyArray<
    readonly [
      name: string,
      value: number,
      availability?: PatternFeatureVector['availability'][number],
    ]
  >,
): PatternFeatureVector {
  const vector: PatternFeatureVector = {
    version:
      PATTERN_FEATURE_SCHEMA.vectorVersion,

    names: Object.freeze(
      entries.map(([name]) => name),
    ),

    values: Object.freeze(
      entries.map(([, value]) => value),
    ),

    availability: Object.freeze(
      entries.map(
        ([, , availability]) =>
          availability ?? 'AVAILABLE',
      ),
    ),
  };

  assertNormalizedPatternFeatureVector(vector);

  return Object.freeze(vector);
}



