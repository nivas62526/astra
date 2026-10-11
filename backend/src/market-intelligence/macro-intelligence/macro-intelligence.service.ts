import { Injectable } from '@nestjs/common';
import {
  MacroAvailability,
  MacroCategory,
  MacroDataInput,
  MacroEvidence,
  MacroFreshness,
  MacroIndicator,
  MacroIntelligenceResult,
  MacroRegime,
} from './macro-intelligence.types';

const CATEGORIES: readonly MacroCategory[] = [
  'INFLATION',
  'INTEREST_RATE',
  'GROWTH',
  'EMPLOYMENT',
  'CURRENCY',
  'COMMODITY',
  'LIQUIDITY',
];
const CORE_CATEGORIES: readonly MacroCategory[] = [
  'INFLATION',
  'INTEREST_RATE',
  'GROWTH',
  'EMPLOYMENT',
];
const FRESHNESS_DAYS: Readonly<Record<MacroCategory, number>> = {
  INFLATION: 90,
  INTEREST_RATE: 120,
  GROWTH: 120,
  EMPLOYMENT: 90,
  CURRENCY: 7,
  COMMODITY: 7,
  LIQUIDITY: 30,
};

interface NormalizedIndicator extends MacroIndicator {
  readonly observationDate: string;
  readonly publishedAt: string;
}

interface ValidationResult {
  readonly valid: readonly NormalizedIndicator[];
  readonly issues: readonly string[];
}

function nonBlank(value: string | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function dateValue(value: string | undefined): string | null {
  const normalized = nonBlank(value);
  if (!normalized) {
    return null;
  }
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.valueOf()) ? null : parsed.toISOString();
}

function comparablePair(
  indicators: readonly NormalizedIndicator[],
): readonly [NormalizedIndicator, NormalizedIndicator] | null {
  if (indicators.length < 2) {
    return null;
  }
  const ordered = [...indicators].sort(
    (left, right) =>
      new Date(left.observationDate).valueOf() -
      new Date(right.observationDate).valueOf(),
  );
  const current = ordered.at(-1);
  const previous = ordered.at(-2);
  if (
    !current ||
    !previous ||
    current.unit !== previous.unit ||
    current.name !== previous.name
  ) {
    return null;
  }
  return [previous, current];
}

@Injectable()
export class MacroIntelligenceService {
  analyze(input?: MacroDataInput): MacroIntelligenceResult {
    const analyzedAt = new Date().toISOString();
    if (!input) {
      return this.unavailable(analyzedAt, null, ['macroData']);
    }

    const country = nonBlank(input.country);
    const asOf = dateValue(input.asOf) ?? analyzedAt;
    const validation = this.validateIndicators(input.indicators);
    const missingInputs = this.missingInputs(country, validation.valid);

    if (!country || validation.valid.length === 0) {
      return {
        ...this.unavailable(analyzedAt, country, missingInputs),
        notes: [
          ...(country ? [] : ['Country is required for macro analysis.']),
          ...(validation.issues.length > 0 ? validation.issues : []),
          ...(validation.valid.length === 0
            ? ['No valid macro indicators were supplied.']
            : []),
        ],
      };
    }

    const evidence = this.buildEvidence(validation.valid, asOf);
    const regimes = this.regimes(validation.valid);
    const stale = evidence.some((item) => item.freshness === 'STALE');
    const availability = this.availability(
      validation.valid,
      validation.issues.length,
      missingInputs,
      stale,
    );

    return {
      version: 'MACRO-INTELLIGENCE-1.0',
      analyzedAt,
      availability,
      country,
      regimes,
      indicatorsAnalyzed: validation.valid.length,
      evidence,
      missingInputs,
      notes: [
        ...validation.issues,
        ...(stale
          ? [
              'Some macro observations are stale for their publication schedule.',
            ]
          : []),
        ...this.trendNotes(validation.valid),
        ...(availability !== 'AVAILABLE'
          ? [
              'Macro coverage is incomplete; conclusions are limited to the supplied evidence.',
            ]
          : []),
      ],
    };
  }

  private validateIndicators(
    indicators: readonly MacroIndicator[] | undefined,
  ): ValidationResult {
    const valid: NormalizedIndicator[] = [];
    const issues: string[] = [];

    for (const indicator of indicators ?? []) {
      const id = nonBlank(indicator?.id);
      const name = nonBlank(indicator?.name);
      const source = nonBlank(indicator?.source);
      const unit = nonBlank(indicator?.unit);
      const observationDate = dateValue(indicator?.observationDate);
      const publishedAt = dateValue(indicator?.publishedAt);
      if (!id || !name || !source || !unit) {
        issues.push(
          `Indicator ${id ?? '(unknown)'} is missing required metadata.`,
        );
        continue;
      }
      if (!CATEGORIES.includes(indicator.category)) {
        issues.push(`Indicator ${id} has an unsupported category.`);
        continue;
      }
      if (!Number.isFinite(indicator.value)) {
        issues.push(`Indicator ${id} has an invalid numerical value.`);
        continue;
      }
      if (!observationDate || !publishedAt) {
        issues.push(`Indicator ${id} has invalid dates.`);
        continue;
      }
      if (
        new Date(publishedAt).valueOf() < new Date(observationDate).valueOf()
      ) {
        issues.push(
          `Indicator ${id} was published before its observation date.`,
        );
        continue;
      }

      valid.push({
        ...indicator,
        id,
        name,
        source,
        unit,
        category: indicator.category,
        observationDate,
        publishedAt,
      });
    }

    return { valid, issues };
  }

  private buildEvidence(
    indicators: readonly NormalizedIndicator[],
    asOf: string,
  ): MacroEvidence[] {
    return indicators.map((indicator) => ({
      indicatorId: indicator.id,
      name: indicator.name,
      category: indicator.category,
      value: indicator.value,
      unit: indicator.unit,
      observationDate: indicator.observationDate,
      publishedAt: indicator.publishedAt,
      source: indicator.source,
      freshness: this.assessFreshness(indicator, asOf),
      assessment: this.assessment(indicator),
    }));
  }

  private assessFreshness(
    indicator: NormalizedIndicator,
    asOf: string,
  ): MacroFreshness {
    const ageMs =
      new Date(asOf).valueOf() - new Date(indicator.observationDate).valueOf();
    return ageMs <= FRESHNESS_DAYS[indicator.category] * 86_400_000
      ? 'FRESH'
      : 'STALE';
  }

  private assessment(indicator: NormalizedIndicator): string {
    switch (indicator.category) {
      case 'INFLATION':
        return 'Reported inflation observation; a trend requires comparable prior observations.';
      case 'INTEREST_RATE':
        return 'Reported policy or interest-rate observation; a policy direction requires comparable prior observations.';
      case 'GROWTH':
        return 'Reported growth observation; a trend requires comparable prior observations.';
      case 'EMPLOYMENT':
        return 'Reported employment observation; interpretation depends on the indicator definition.';
      default:
        return 'Reported macro observation retained as traceable evidence.';
    }
  }

  private regimes(indicators: readonly NormalizedIndicator[]): MacroRegime[] {
    const regimes = new Set<MacroRegime>();
    this.analyzeInflation(indicators).forEach((regime) => regimes.add(regime));
    this.analyzeMonetaryPolicy(indicators).forEach((regime) =>
      regimes.add(regime),
    );
    this.analyzeGrowthAndEmployment(indicators).forEach((regime) =>
      regimes.add(regime),
    );
    if (regimes.size > 1) {
      regimes.add('MIXED');
    }
    return regimes.size > 0 ? [...regimes] : ['UNKNOWN'];
  }

  private analyzeInflation(
    indicators: readonly NormalizedIndicator[],
  ): MacroRegime[] {
    const pair = comparablePair(
      indicators.filter((indicator) => indicator.category === 'INFLATION'),
    );
    if (!pair) {
      return [];
    }
    return pair[1].value > pair[0].value
      ? ['INFLATIONARY']
      : pair[1].value < pair[0].value
        ? ['DISINFLATIONARY']
        : [];
  }

  private analyzeMonetaryPolicy(
    indicators: readonly NormalizedIndicator[],
  ): MacroRegime[] {
    const pair = comparablePair(
      indicators.filter((indicator) => indicator.category === 'INTEREST_RATE'),
    );
    if (!pair) {
      return [];
    }
    return pair[1].value > pair[0].value
      ? ['TIGHTENING']
      : pair[1].value < pair[0].value
        ? ['EASING']
        : [];
  }

  private analyzeGrowthAndEmployment(
    indicators: readonly NormalizedIndicator[],
  ): MacroRegime[] {
    const pair = comparablePair(
      indicators.filter((indicator) => indicator.category === 'GROWTH'),
    );
    return pair && pair[1].value > pair[0].value ? ['GROWTH'] : [];
  }

  private missingInputs(
    country: string | null,
    indicators: readonly NormalizedIndicator[],
  ): string[] {
    const present = new Set(indicators.map((indicator) => indicator.category));
    return [
      ...(country ? [] : ['country']),
      ...CORE_CATEGORIES.filter((category) => !present.has(category)).map(
        (category) => `indicator:${category}`,
      ),
    ];
  }

  private availability(
    indicators: readonly NormalizedIndicator[],
    invalidCount: number,
    missingInputs: readonly string[],
    stale: boolean,
  ): MacroAvailability {
    if (indicators.length === 0) {
      return 'UNAVAILABLE';
    }
    return invalidCount > 0 || missingInputs.length > 0 || stale
      ? 'PARTIAL'
      : 'AVAILABLE';
  }

  private trendNotes(indicators: readonly NormalizedIndicator[]): string[] {
    const notes: string[] = [];
    for (const category of ['INFLATION', 'INTEREST_RATE', 'GROWTH'] as const) {
      if (
        !comparablePair(
          indicators.filter((indicator) => indicator.category === category),
        )
      ) {
        notes.push(
          `${category} has insufficient comparable history to establish a trend.`,
        );
      }
    }
    return notes;
  }

  private unavailable(
    analyzedAt: string,
    country: string | null,
    missingInputs: readonly string[],
  ): MacroIntelligenceResult {
    return {
      version: 'MACRO-INTELLIGENCE-1.0',
      analyzedAt,
      availability: 'UNAVAILABLE',
      country,
      regimes: ['UNKNOWN'],
      indicatorsAnalyzed: 0,
      evidence: [],
      missingInputs,
      notes: [],
    };
  }
}
