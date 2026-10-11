export type MacroCategory =
  | 'INFLATION'
  | 'INTEREST_RATE'
  | 'GROWTH'
  | 'EMPLOYMENT'
  | 'CURRENCY'
  | 'COMMODITY'
  | 'LIQUIDITY';

export interface MacroIndicator {
  readonly id: string;
  readonly name: string;
  readonly category: MacroCategory;
  readonly value: number;
  readonly unit: string;
  readonly observationDate: string;
  readonly publishedAt: string;
  readonly source: string;
}

export interface MacroDataInput {
  readonly country: string;
  readonly indicators: readonly MacroIndicator[];
  readonly asOf?: string;
}

export type MacroRegime =
  | 'GROWTH'
  | 'INFLATIONARY'
  | 'DISINFLATIONARY'
  | 'TIGHTENING'
  | 'EASING'
  | 'MIXED'
  | 'UNKNOWN';

export type MacroAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
export type MacroFreshness = 'FRESH' | 'STALE';

export interface MacroEvidence {
  readonly indicatorId: string;
  readonly name: string;
  readonly category: MacroCategory;
  readonly value: number;
  readonly unit: string;
  readonly observationDate: string;
  readonly publishedAt: string;
  readonly source: string;
  readonly freshness: MacroFreshness;
  readonly assessment: string;
}

export interface MacroIntelligenceResult {
  readonly version: 'MACRO-INTELLIGENCE-1.0';
  readonly analyzedAt: string;
  readonly availability: MacroAvailability;
  readonly country: string | null;
  readonly regimes: readonly MacroRegime[];
  readonly indicatorsAnalyzed: number;
  readonly evidence: readonly MacroEvidence[];
  readonly missingInputs: readonly string[];
  readonly notes: readonly string[];
}
