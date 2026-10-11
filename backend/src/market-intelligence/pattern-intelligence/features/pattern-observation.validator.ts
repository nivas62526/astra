import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_MOMENTUM_STATES,
  PATTERN_REGIME_STATES,
  PATTERN_STRUCTURE_STATES,
  PATTERN_TREND_STATES,
  PATTERN_VOLATILITY_STATES,
  PATTERN_VOLUME_STATES,
  PATTERN_TIMEFRAMES,
  PatternObservation,
} from './pattern-feature.types';

import {
  PatternValidationIssue,
  PatternValidationIssueCode,
  PatternValidationResult,
  validatePatternFeatureVector,
} from './pattern-feature.schema';

/**
 * Keys that are future-derived and therefore forbidden inside
 * a feature observation.
 */
export const PATTERN_FORBIDDEN_LOOKAHEAD_KEYS: readonly string[] =
  Object.freeze([
    'outcome',
    'outcomeClass',
    'forwardReturnPercentage',
    'maxFavorableExcursionPercentage',
    'maxAdverseExcursionPercentage',
  ]);

const MAX_SCAN_DEPTH = 12;

export class PatternObservationError extends Error {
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
      `Invalid ASTRA pattern observation: ${preview}${more}`,
    );

    this.name = 'PatternObservationError';
  }
}

function isOneOf(
  allowed: readonly string[],
  value: unknown,
): boolean {
  return (
    typeof value === 'string' &&
    allowed.includes(value)
  );
}

function findLeakedKeys(
  node: unknown,
  path: string,
  found: string[],
  visited: WeakSet<object>,
  depth: number,
): void {
  if (
    depth > MAX_SCAN_DEPTH ||
    node === null ||
    typeof node !== 'object'
  ) {
    return;
  }

  if (visited.has(node)) {
    return;
  }

  visited.add(node);

  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      findLeakedKeys(
        item,
        `${path}[${index}]`,
        found,
        visited,
        depth + 1,
      );
    });

    return;
  }

  for (const [key, child] of Object.entries(node)) {
    const childPath = path
      ? `${path}.${key}`
      : key;

    if (
      PATTERN_FORBIDDEN_LOOKAHEAD_KEYS.includes(key)
    ) {
      found.push(childPath);
    }

    findLeakedKeys(
      child,
      childPath,
      found,
      visited,
      depth + 1,
    );
  }
}

function isStrictIso8601Timestamp(
  value: unknown,
): value is string {
  if (typeof value !== 'string') {
    return false;
  }

  const iso8601 =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

  return (
    iso8601.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

export function validatePatternObservation(
  observation: PatternObservation,
): PatternValidationResult {
  const issues: PatternValidationIssue[] = [];

  const add = (
    code: PatternValidationIssueCode,
    path: string,
    message: string,
  ): void => {
    issues.push({ code, path, message });
  };

  if (
    observation.contractVersion !==
    PATTERN_FEATURE_CONTRACT_VERSION
  ) {
    add(
      'VERSION_MISMATCH',
      'contractVersion',
      `Expected ${PATTERN_FEATURE_CONTRACT_VERSION}, received ${String(observation.contractVersion)}`,
    );
  }

  const { identity } = observation;

  for (
    const field of [
      'symbol',
      'exchange',
      'currency',
      'source',
    ] as const
  ) {
    const value = identity[field];

    if (
      typeof value !== 'string' ||
      value.trim() === ''
    ) {
      add(
        'INVALID_FIELD',
        `identity.${field}`,
        `${field} must be a non-empty string`,
      );
    }
  }

  if (
    !isStrictIso8601Timestamp(
      identity.timestamp,
    )
  ) {
    add(
      'INVALID_FIELD',
      'identity.timestamp',
      'timestamp must be a valid ISO-8601 timestamp with timezone',
    );
  }

  if (
    !isOneOf(
      PATTERN_TIMEFRAMES,
      identity.timeframe,
    )
  ) {
    add(
      'INVALID_FIELD',
      'identity.timeframe',
      `Unknown timeframe: ${String(identity.timeframe)}`,
    );
  }

  if (
    observation.currentPrice !== null &&
    (
      !Number.isFinite(
        observation.currentPrice,
      ) ||
      observation.currentPrice <= 0
    )
  ) {
    add(
      'INVALID_FIELD',
      'currentPrice',
      'currentPrice must be null or a finite positive number',
    );
  }

  const { marketState } =
    observation;

  const stateChecks: ReadonlyArray<
    readonly [
      string,
      readonly string[],
      unknown,
    ]
  > = [
    [
      'trend',
      PATTERN_TREND_STATES,
      marketState.trend,
    ],
    [
      'momentum',
      PATTERN_MOMENTUM_STATES,
      marketState.momentum,
    ],
    [
      'volatility',
      PATTERN_VOLATILITY_STATES,
      marketState.volatility,
    ],
    [
      'volume',
      PATTERN_VOLUME_STATES,
      marketState.volume,
    ],
    [
      'structure',
      PATTERN_STRUCTURE_STATES,
      marketState.structure,
    ],
    [
      'regime',
      PATTERN_REGIME_STATES,
      marketState.regime,
    ],
  ];

  for (
    const [field, allowed, value] of stateChecks
  ) {
    if (!isOneOf(allowed, value)) {
      add(
        'INVALID_FIELD',
        `marketState.${field}`,
        `Unknown ${field} state: ${String(value)}`,
      );
    }
  }

  const { quality } = observation;

  if (
    !Number.isFinite(quality.score) ||
    quality.score < 0 ||
    quality.score > 1
  ) {
    add(
      'OUT_OF_RANGE',
      'quality.score',
      'quality.score must be within [0, 1]',
    );
  }

  if (
    typeof quality.valid !== 'boolean'
  ) {
    add(
      'INVALID_FIELD',
      'quality.valid',
      'quality.valid must be boolean',
    );
  }

  if (
    !Number.isInteger(
      quality.issueCount,
    ) ||
    quality.issueCount < 0
  ) {
    add(
      'INVALID_FIELD',
      'quality.issueCount',
      'issueCount must be a non-negative integer',
    );
  }

  for (
    const issue of validatePatternFeatureVector(
      observation.featureVector,
    ).issues
  ) {
    issues.push({
      ...issue,
      path: `featureVector.${issue.path}`,
    });
  }

  const leaked: string[] = [];

  findLeakedKeys(
    observation,
    '',
    leaked,
    new WeakSet<object>(),
    0,
  );

  for (const path of leaked) {
    add(
      'LOOKAHEAD_LEAK',
      path,
      'Observation contains a future-derived outcome field',
    );
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function assertValidPatternObservation(
  observation: PatternObservation,
): void {
  const result =
    validatePatternObservation(
      observation,
    );

  if (!result.valid) {
    throw new PatternObservationError(
      result.issues,
    );
  }
}
