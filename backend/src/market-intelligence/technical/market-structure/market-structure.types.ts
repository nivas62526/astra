import {
  FibonacciSwingPoint,
} from '../fibonacci/swing/fibonacci-swing.types';

export type MarketStructureLabel =
  | 'HH'
  | 'HL'
  | 'LH'
  | 'LL';

export type MarketStructureBias =
  | 'BULLISH'
  | 'BEARISH'
  | 'RANGE'
  | 'TRANSITION';

export type MarketStructureEventType =
  | 'BOS'
  | 'CHoCH';

export type MarketStructureDirection =
  | 'BULLISH'
  | 'BEARISH';

export type MarketStructureStatus =
  | 'ANALYZED'
  | 'INSUFFICIENT_DATA'
  | 'INVALID_DATA';

export interface MarketStructurePoint {
  swing: FibonacciSwingPoint;
  label: MarketStructureLabel;
}

export interface MarketStructureEvent {
  type: MarketStructureEventType;
  direction: MarketStructureDirection;
  price: number;
  timestamp: string;
  referenceSwing: MarketStructurePoint;
  evidence: string[];
}

export interface MarketStructureResult {
  interval: string;
  timestamp: string | null;

  status: MarketStructureStatus;

  bias: MarketStructureBias;

  swingPoints: MarketStructurePoint[];

  higherHighs: MarketStructurePoint[];
  higherLows: MarketStructurePoint[];
  lowerHighs: MarketStructurePoint[];
  lowerLows: MarketStructurePoint[];

  latestEvent: MarketStructureEvent | null;
  events: MarketStructureEvent[];

  confidence: number;

  evidence: string[];
}
