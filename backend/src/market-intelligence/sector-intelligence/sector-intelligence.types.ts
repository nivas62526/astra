export interface SectorInstrument {
  readonly symbol: string;
  readonly sectorId: string;
  readonly assetClass: string;
  readonly market: string;
  readonly currency: string;
}

export interface SectorObservation {
  readonly timestamp: string;
  readonly close: number;
  readonly source: string;
}

export interface SectorDefinition {
  readonly id: string;
  readonly constituents: readonly SectorInstrument[];
  readonly weights?: Readonly<Record<string, number>>;
}

export interface SectorAnalysisInput {
  readonly benchmark: SectorInstrument;
  readonly benchmarkObservations: readonly SectorObservation[];
  readonly sectors: readonly SectorDefinition[];
  readonly constituentObservations: Readonly<
    Record<string, readonly SectorObservation[]>
  >;
}

export interface SectorPerformance {
  readonly sectorId: string;
  readonly returnPercent: number | null;
  readonly relativeStrengthPercent: number | null;
  readonly windowStart: string | null;
  readonly windowEnd: string | null;
  readonly methodology: 'SUPPLIED_WEIGHTS' | 'EQUAL_WEIGHTED' | 'UNAVAILABLE';
  readonly concentrationPercent: number | null;
}

export interface SectorBreadth {
  readonly sectorId: string;
  readonly advancing: number;
  readonly declining: number;
  readonly unchanged: number;
  readonly validConstituents: number;
  readonly participationPercent: number | null;
}

export type SectorAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';

export interface SectorIntelligenceResult {
  readonly version: 'SECTOR-INTELLIGENCE-1.0';
  readonly analyzedAt: string;
  readonly availability: SectorAvailability;
  readonly performances: readonly SectorPerformance[];
  readonly breadth: readonly SectorBreadth[];
  readonly rankings: readonly string[];
  readonly rotation: readonly string[];
  readonly evidence: readonly string[];
  readonly warnings: readonly string[];
}
