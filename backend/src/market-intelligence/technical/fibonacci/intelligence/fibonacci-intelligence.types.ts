import { FibonacciSwingAnalysis } from '../swing/fibonacci-swing.types';
import {
  FibonacciRetracementResult,
} from '../retracement/fibonacci-retracement.types';
import {
  FibonacciExtensionResult,
} from '../extension/fibonacci-extension.types';
import {
  FibonacciProjectionResult,
} from '../projection/fibonacci-projection.types';
import {
  FibonacciZone,
  FibonacciZoneDirection,
  FibonacciZoneInteraction,
  FibonacciZoneResult,
} from '../zones/fibonacci-zones.types';
import {
  FibonacciConfluence,
  FibonacciConfluenceResult,
} from '../confluence/fibonacci-confluence.types';
import {
  FibonacciMtfAlignment,
  FibonacciMtfResult,
} from '../mtf/fibonacci-mtf.types';

export interface FibonacciIntelligenceInput {
  swing: FibonacciSwingAnalysis;
  retracement: FibonacciRetracementResult;
  extension: FibonacciExtensionResult;
  projection: FibonacciProjectionResult;
  zones: FibonacciZoneResult;
  confluence: FibonacciConfluenceResult;
  mtf: FibonacciMtfResult;
}

export type FibonacciIntelligenceBias =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL';

export type FibonacciIntelligenceLevelSource =
  | 'RETRACEMENT'
  | 'EXTENSION'
  | 'PROJECTION';

export interface FibonacciIntelligenceKeyLevel {
  source: FibonacciIntelligenceLevelSource;
  ratio: number;
  label: string;
  price: number;
  relevance: number;
  distanceFromPricePercentage: number;
  state: string;
}

export interface FibonacciIntelligenceEvidence {
  source:
    | 'SWING'
    | 'RETRACEMENT'
    | 'EXTENSION'
    | 'PROJECTION'
    | 'ZONE'
    | 'CONFLUENCE'
    | 'MTF';

  direction: FibonacciZoneDirection;
  strength: number;
  description: string;
}

export interface FibonacciIntelligenceResult {
  currentPrice: number | null;

  swing: FibonacciSwingAnalysis;
  retracement: FibonacciRetracementResult;
  extension: FibonacciExtensionResult;
  projection: FibonacciProjectionResult;
  zones: FibonacciZoneResult;
  confluence: FibonacciConfluenceResult;
  mtf: FibonacciMtfResult;

  directionalBias: FibonacciIntelligenceBias;

  strongestLevel: FibonacciIntelligenceKeyLevel | null;
  strongestZone: FibonacciZone | null;
  strongestConfluence: FibonacciConfluence | null;
  strongestMtfAlignment: FibonacciMtfAlignment | null;

  nearestZone: FibonacciZone | null;
  nearestConfluence: FibonacciConfluence | null;
  nearestMtfAlignment: FibonacciMtfAlignment | null;

  currentPriceInteraction: FibonacciZoneInteraction | null;

  evidence: FibonacciIntelligenceEvidence[];

  componentConfidence: {
    swing: number;
    retracement: number;
    extension: number;
    projection: number;
    zones: number;
    confluence: number;
    mtf: number;
  };

  confidence: number;
}
