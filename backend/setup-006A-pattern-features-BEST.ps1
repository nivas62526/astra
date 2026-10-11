#Requires -Version 5.1

<#
.SYNOPSIS
  Scaffolds ASTRA 006A — Pattern Feature Contract.

.DESCRIPTION
  Creates the feature-only contract, normalized feature-vector schema,
  runtime validators, look-ahead leakage guard, and targeted tests.

  006A deliberately does NOT create:
    - pattern extraction logic
    - dataset generation
    - model training
    - inference
    - outcome calculation

  Those belong to later 006 stages.

.PARAMETER BackendPath
  ASTRA backend root. Must contain package.json.

.PARAMETER Force
  Overwrite files that already exist.

.PARAMETER SkipTypecheck
  Skip npx tsc --noEmit.

.PARAMETER SkipTests
  Skip the targeted Jest run.
#>

[CmdletBinding()]
param(
  [string]$BackendPath = "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend",
  [switch]$Force,
  [switch]$SkipTypecheck,
  [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# ---------- helpers ----------------------------------------------------------

function Write-SourceFile {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Content
  )

  if ((Test-Path -LiteralPath $Path) -and -not $Force) {
    return 'SKIPPED'
  }

  $existed = Test-Path -LiteralPath $Path

  # LF endings, exactly one trailing newline, UTF-8 without BOM.
  $normalized = ($Content -replace "`r`n", "`n").TrimEnd() + "`n"
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $normalized, $utf8NoBom)

  if ($existed) { return 'OVERWRITTEN' }
  return 'CREATED'
}

function Invoke-Native {
  param(
    [Parameter(Mandatory = $true)][string]$Title,
    [Parameter(Mandatory = $true)][scriptblock]$Command
  )

  Write-Host "`n=== $Title ===" -ForegroundColor Yellow
  & $Command

  if ($LASTEXITCODE -ne 0) {
    throw "$Title failed with exit code $LASTEXITCODE"
  }

  Write-Host "$Title passed" -ForegroundColor Green
}

# ---------- preflight --------------------------------------------------------

if (-not (Test-Path -LiteralPath $BackendPath -PathType Container)) {
  throw "Backend path not found: $BackendPath"
}

$root = (Resolve-Path -LiteralPath $BackendPath).Path
$packageJson = Join-Path $root 'package.json'

if (-not (Test-Path -LiteralPath $packageJson -PathType Leaf)) {
  throw "No package.json in $root - is this the ASTRA backend root?"
}

$base = Join-Path $root 'src\market-intelligence\pattern-intelligence\features'
$jestTarget = 'src/market-intelligence/pattern-intelligence/features'

# ---------- source files -----------------------------------------------------

$files = [ordered]@{}

$files['pattern-feature.types.ts'] = @'
import {
  MarketAssetType,
  MarketDataInterval,
} from '../../domain/market.types';

import {
  PriceTrendFeatures,
} from '../../technical/price-trend/price-trend.types';

import {
  MomentumFeatures,
} from '../../technical/momentum/momentum.types';

import {
  VolatilityFeatures,
} from '../../technical/volatility/volatility.types';

import {
  VolumeFeatures,
} from '../../technical/volume/volume.types';

import {
  SupportResistanceFeatures,
} from '../../technical/support-resistance/support-resistance.types';

import {
  FibonacciIntelligenceResult,
} from '../../technical/fibonacci/intelligence/fibonacci-intelligence.types';

import {
  CandlestickIntelligenceResult,
} from '../../technical/candlestick/candlestick.types';

import {
  ChartPatternIntelligenceResult,
} from '../../technical/chart-pattern/chart-pattern.types';

import {
  MarketStructureResult,
} from '../../technical/market-structure/market-structure.types';

import {
  MultiTimeframeResult,
} from '../../technical/multi-timeframe/multi-timeframe.types';

import {
  TechnicalConfluenceResult,
} from '../../technical/confluence/technical-confluence.types';

/**
 * ASTRA 006A — Pattern Feature Contract
 *
 * This contract represents information available AT observation time.
 *
 * CRITICAL TEMPORAL RULE:
 * PatternObservation MUST NOT contain future-derived information.
 *
 * Future outcomes are represented separately by PatternOutcome and are
 * attached only during dataset/label generation.
 */

export const PATTERN_FEATURE_CONTRACT_VERSION = '006A-1.0';

export const PATTERN_FEATURE_VECTOR_VERSION = '006A-VECTOR-1';

export const PATTERN_TREND_STATES = [
  'BULLISH',
  'BEARISH',
  'NEUTRAL',
] as const;

export const PATTERN_MOMENTUM_STATES = [
  'BULLISH',
  'BEARISH',
  'NEUTRAL',
  'OVERSOLD',
  'OVERBOUGHT',
] as const;

export const PATTERN_VOLATILITY_STATES = [
  'LOW',
  'NORMAL',
  'HIGH',
  'UNKNOWN',
] as const;

export const PATTERN_VOLUME_STATES = [
  'ACCUMULATION',
  'DISTRIBUTION',
  'NEUTRAL',
  'UNKNOWN',
] as const;

export const PATTERN_STRUCTURE_STATES = [
  'BULLISH',
  'BEARISH',
  'RANGE',
  'TRANSITION',
  'UNKNOWN',
] as const;

export const PATTERN_REGIME_STATES = [
  'TRENDING_BULLISH',
  'TRENDING_BEARISH',
  'RANGE',
  'HIGH_VOLATILITY',
  'LOW_VOLATILITY',
  'TRANSITION',
  'UNKNOWN',
] as const;

export const PATTERN_OUTCOME_CLASSES = [
  'POSITIVE',
  'NEGATIVE',
  'NEUTRAL',
  'UNRESOLVED',
] as const;

export const PATTERN_TIMEFRAMES = [
  'TICK',
  '1M',
  '5M',
  '15M',
  '30M',
  '1H',
  '1D',
  '1W',
] as const;

export type PatternTrendState =
  (typeof PATTERN_TREND_STATES)[number];

export type PatternMomentumState =
  (typeof PATTERN_MOMENTUM_STATES)[number];

export type PatternVolatilityState =
  (typeof PATTERN_VOLATILITY_STATES)[number];

export type PatternVolumeState =
  (typeof PATTERN_VOLUME_STATES)[number];

export type PatternStructureState =
  (typeof PATTERN_STRUCTURE_STATES)[number];

export type PatternRegimeState =
  (typeof PATTERN_REGIME_STATES)[number];

export type PatternOutcomeClass =
  (typeof PATTERN_OUTCOME_CLASSES)[number];

export type PatternTimeframe =
  (typeof PATTERN_TIMEFRAMES)[number];

export interface PatternObservationIdentity {
  readonly symbol: string;
  readonly exchange: string;
  readonly assetType: MarketAssetType;
  readonly currency: string;

  /**
   * Canonical ASTRA market interval.
   * Must match MarketDataInterval exactly.
   */
  readonly timeframe: MarketDataInterval;

  /**
   * ISO-8601 timestamp of the bar/observation point.
   */
  readonly timestamp: string;

  /**
   * Data source/provider identifier.
   */
  readonly source: string;
}

export interface PatternMarketState {
  readonly trend: PatternTrendState;
  readonly momentum: PatternMomentumState;
  readonly volatility: PatternVolatilityState;
  readonly volume: PatternVolumeState;
  readonly structure: PatternStructureState;
  readonly regime: PatternRegimeState;
}

/**
 * Raw deterministic evidence from ASTRA 005A–005K.
 *
 * 006 does not replace, retrain, or modify these engines.
 */
export interface PatternTechnicalEvidence {
  readonly priceTrend: PriceTrendFeatures;
  readonly momentum: MomentumFeatures;
  readonly volatility: VolatilityFeatures;
  readonly volume: VolumeFeatures;
  readonly supportResistance: SupportResistanceFeatures;
  readonly fibonacci: FibonacciIntelligenceResult;
  readonly candlestick: CandlestickIntelligenceResult;
  readonly chartPattern: ChartPatternIntelligenceResult;
  readonly marketStructure: MarketStructureResult;
  readonly multiTimeframe: MultiTimeframeResult;
  readonly technicalConfluence: TechnicalConfluenceResult;
}

/**
 * Stable numerical representation consumed by later ML/dataset stages.
 *
 * names[i] describes values[i].
 * Every value must be finite and normalized into [0, 1].
 *
 * 006B will define the actual ordered feature vocabulary.
 */
export interface PatternFeatureVector {
  readonly version: typeof PATTERN_FEATURE_VECTOR_VERSION;
  readonly names: readonly string[];
  readonly values: readonly number[];
}

export interface PatternObservationQuality {
  /**
   * Normalized data-quality score in [0, 1].
   */
  readonly score: number;

  readonly valid: boolean;

  readonly issueCount: number;
}

/**
 * Feature-only observation.
 *
 * DO NOT add:
 *   forwardReturnPercentage
 *   maxFavorableExcursionPercentage
 *   maxAdverseExcursionPercentage
 *   outcomeClass
 *   or any other future-derived field.
 */
export interface PatternObservation {
  readonly contractVersion: typeof PATTERN_FEATURE_CONTRACT_VERSION;
  readonly identity: PatternObservationIdentity;
  readonly currentPrice: number | null;
  readonly marketState: PatternMarketState;
  readonly technicalEvidence: PatternTechnicalEvidence;
  readonly featureVector: PatternFeatureVector;
  readonly quality: PatternObservationQuality;
}

/**
 * Future-derived label horizon.
 */
export interface PatternOutcomeHorizon {
  readonly bars: number;
  readonly interval: MarketDataInterval;
}

/**
 * Future-derived outcome.
 *
 * This interface MUST remain separate from PatternObservation.
 */
export interface PatternOutcome {
  readonly horizon: PatternOutcomeHorizon;

  readonly forwardReturnPercentage: number | null;

  readonly maxFavorableExcursionPercentage: number | null;

  readonly maxAdverseExcursionPercentage: number | null;

  readonly outcomeClass: PatternOutcomeClass;
}

/**
 * Training-only composition.
 *
 * Observation exists first.
 * Outcome is generated later from future market data.
 */
export interface LabeledPatternObservation {
  readonly observation: PatternObservation;
  readonly outcome: PatternOutcome;
}
'@

$files['pattern-feature.schema.ts'] = @'
import {
  PATTERN_FEATURE_VECTOR_VERSION,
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
    readonly [name: string, value: number]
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
  };

  assertNormalizedPatternFeatureVector(vector);

  return Object.freeze(vector);
}
'@

$files['pattern-observation.validator.ts'] = @'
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
'@

$files['pattern-feature.schema.spec.ts'] = @'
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

    it('rejects an incompatible vector version', () => {
      expect(
        isNormalizedPatternFeatureVector({
          version:
            'wrong-version' as typeof PATTERN_FEATURE_VECTOR_VERSION,
          names: ['feature'],
          values: [0.5],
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
'@

$files['pattern-observation.validator.spec.ts'] = @'
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PatternObservation,
  PatternTechnicalEvidence,
} from './pattern-feature.types';

import {
  PatternObservationError,
  assertValidPatternObservation,
  validatePatternObservation,
} from './pattern-observation.validator';

function buildObservation(
  overrides: Record<string, unknown> = {},
): PatternObservation {
  return {
    contractVersion:
      PATTERN_FEATURE_CONTRACT_VERSION,

    identity: {
      symbol: 'RELIANCE',
      exchange: 'NSE',
      assetType: 'EQUITY',
      currency: 'INR',
      timeframe: '1D',
      timestamp:
        '2026-01-15T09:15:00.000Z',
      source: 'test',
    },

    currentPrice: 2500,

    marketState: {
      trend: 'BULLISH',
      momentum: 'NEUTRAL',
      volatility: 'NORMAL',
      volume: 'ACCUMULATION',
      structure: 'BULLISH',
      regime: 'TRENDING_BULLISH',
    },

    technicalEvidence:
      {} as PatternTechnicalEvidence,

    featureVector: {
      version:
        PATTERN_FEATURE_VECTOR_VERSION,
      names: [
        'trend',
        'momentum',
      ],
      values: [
        0.8,
        0.5,
      ],
    },

    quality: {
      score: 0.9,
      valid: true,
      issueCount: 0,
    },

    ...overrides,
  } as unknown as PatternObservation;
}

const codes = (
  observation: PatternObservation,
): string[] =>
  validatePatternObservation(
    observation,
  ).issues.map(
    (issue) => issue.code,
  );

describe('ASTRA 006A Pattern Observation Validator', () => {
  it('accepts a well-formed observation', () => {
    expect(
      validatePatternObservation(
        buildObservation(),
      ).valid,
    ).toBe(true);
  });

  it('accepts a null current price', () => {
    expect(
      validatePatternObservation(
        buildObservation({
          currentPrice: null,
        }),
      ).valid,
    ).toBe(true);
  });

  it('rejects a wrong contract version', () => {
    expect(
      codes(
        buildObservation({
          contractVersion: '999',
        }),
      ),
    ).toContain(
      'VERSION_MISMATCH',
    );
  });

  it('rejects invalid prices', () => {
    expect(
      codes(
        buildObservation({
          currentPrice: 0,
        }),
      ),
    ).toContain(
      'INVALID_FIELD',
    );

    expect(
      codes(
        buildObservation({
          currentPrice: Number.NaN,
        }),
      ),
    ).toContain(
      'INVALID_FIELD',
    );
  });

  it('rejects a non-ISO timestamp', () => {
    const base =
      buildObservation();

    const bad =
      buildObservation({
        identity: {
          ...base.identity,
          timestamp:
            '15/01/2026 09:15',
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'identity.timestamp',
    );
  });

  it('rejects an invalid timeframe', () => {
    const base =
      buildObservation();

    const bad =
      buildObservation({
        identity: {
          ...base.identity,
          timeframe: '1d',
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'identity.timeframe',
    );
  });

  it('rejects unknown market states', () => {
    const base =
      buildObservation();

    const bad =
      buildObservation({
        marketState: {
          ...base.marketState,
          trend: 'SIDEWAYS',
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'marketState.trend',
    );
  });

  it('rejects invalid quality values', () => {
    expect(
      codes(
        buildObservation({
          quality: {
            score: 1.2,
            valid: true,
            issueCount: 0,
          },
        }),
      ),
    ).toContain(
      'OUT_OF_RANGE',
    );

    expect(
      codes(
        buildObservation({
          quality: {
            score: 0.8,
            valid: true,
            issueCount: -1,
          },
        }),
      ),
    ).toContain(
      'INVALID_FIELD',
    );
  });

  it('surfaces feature-vector errors with a prefixed path', () => {
    const bad =
      buildObservation({
        featureVector: {
          version:
            PATTERN_FEATURE_VECTOR_VERSION,
          names: ['a'],
          values: [5],
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'featureVector.values[0]',
    );
  });

  it('detects direct look-ahead leakage', () => {
    const leaky =
      buildObservation({
        outcomeClass: 'POSITIVE',
      });

    const result =
      validatePatternObservation(
        leaky,
      );

    expect(result.valid).toBe(false);

    expect(
      result.issues,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'LOOKAHEAD_LEAK',
          path: 'outcomeClass',
        }),
      ]),
    );
  });

  it('detects nested look-ahead leakage', () => {
    const leaky =
      buildObservation({
        technicalEvidence: {
          priceTrend: {
            forwardReturnPercentage: 4.2,
          },
        },
      });

    const result =
      validatePatternObservation(
        leaky,
      );

    expect(result.valid).toBe(false);

    expect(
      result.issues,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'LOOKAHEAD_LEAK',
          path:
            'technicalEvidence.priceTrend.forwardReturnPercentage',
        }),
      ]),
    );
  });

  it('survives circular evidence references', () => {
    const evidence:
      Record<string, unknown> = {};

    evidence.self = evidence;

    expect(
      validatePatternObservation(
        buildObservation({
          technicalEvidence: evidence,
        }),
      ).valid,
    ).toBe(true);
  });

  it('throws a typed observation error when invalid', () => {
    expect(() =>
      assertValidPatternObservation(
        buildObservation({
          currentPrice: -1,
        }),
      ),
    ).toThrow(
      PatternObservationError,
    );
  });

  it('does not throw for a valid observation', () => {
    expect(() =>
      assertValidPatternObservation(
        buildObservation(),
      ),
    ).not.toThrow();
  });
});
'@

# ---------- write ------------------------------------------------------------

Push-Location $root

try {
  New-Item -ItemType Directory -Force -Path $base | Out-Null

  $report = foreach ($name in $files.Keys) {
    $status = Write-SourceFile `
      -Path (Join-Path $base $name) `
      -Content $files[$name]

    [pscustomobject]@{
      File = $name
      Status = $status
    }
  }

  Write-Host "`n=== 006A FILES ===" -ForegroundColor Cyan
  $report | Format-Table -AutoSize

  if (
    -not $Force -and
    ($report | Where-Object Status -eq 'SKIPPED')
  ) {
    Write-Host `
      "Existing files were preserved. Re-run with -Force only when you intentionally want to replace them." `
      -ForegroundColor DarkYellow
  }

  if (-not $SkipTypecheck) {
    Invoke-Native 'TYPECHECK' {
      npx tsc --noEmit
    }
  }

  if (-not $SkipTests) {
    Invoke-Native '006A TARGETED TESTS' {
      npx jest $jestTarget --runInBand
    }
  }

  Write-Host "`n=== 006A COMPLETE ===" -ForegroundColor Green
}
catch {
  Write-Host "`n=== 006A FAILED ===" -ForegroundColor Red
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}
finally {
  Pop-Location
}
