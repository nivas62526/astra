export interface IntermarketInstrument {
  readonly symbol: string;
  readonly assetClass: string;
  readonly market: string;
  readonly currency: string;
}

export interface IntermarketObservation {
  readonly timestamp: string;
  readonly close: number;
  readonly source: string;
}

export interface IntermarketRelationshipInput {
  readonly target: IntermarketInstrument;
  readonly related: readonly IntermarketInstrument[];
  readonly targetObservations: readonly IntermarketObservation[];
  readonly relatedObservations: Readonly<
    Record<string, readonly IntermarketObservation[]>
  >;
}

export interface IntermarketCorrelation {
  readonly relatedSymbol: string;
  readonly coefficient: number | null;
  readonly sampleSize: number;
  readonly windowStart: string | null;
  readonly windowEnd: string | null;
  readonly valid: boolean;
}

export type IntermarketSignalState =
  'CONFIRMING' | 'CONFLICTING' | 'NEUTRAL' | 'INSUFFICIENT_DATA';

export interface IntermarketSignal {
  readonly relatedSymbol: string;
  readonly state: IntermarketSignalState;
  readonly reason: string;
}

export type IntermarketAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';

export interface IntermarketIntelligenceResult {
  readonly version: 'INTERMARKET-INTELLIGENCE-1.0';
  readonly analyzedAt: string;
  readonly availability: IntermarketAvailability;
  readonly relationships: readonly IntermarketCorrelation[];
  readonly signals: readonly IntermarketSignal[];
  readonly evidence: readonly string[];
  readonly warnings: readonly string[];
}
