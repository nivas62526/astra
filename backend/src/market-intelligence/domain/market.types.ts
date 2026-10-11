export type MarketAssetType =
  | 'EQUITY'
  | 'INDEX'
  | 'ETF'
  | 'FUTURE'
  | 'OPTION'
  | 'CURRENCY'
  | 'COMMODITY'
  | 'CRYPTO';

export type MarketDataInterval =
  | 'TICK'
  | '1M'
  | '5M'
  | '15M'
  | '30M'
  | '1H'
  | '1D'
  | '1W';

export interface MarketInstrument {
  symbol: string;
  exchange: string;
  assetType: MarketAssetType;
  currency: string;
}

export interface MarketCandle {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketSnapshot {
  instrument: MarketInstrument;
  interval: MarketDataInterval;
  candles: MarketCandle[];

  source: string;
  fetchedAt: string;

  dataQuality?: DataQualityResult;
}

export interface DataQualityIssue {
  code:
    | 'INVALID_OHLC'
    | 'NEGATIVE_PRICE'
    | 'NEGATIVE_VOLUME'
    | 'INVALID_TIMESTAMP'
    | 'MISSING_CANDLE'
    | 'DUPLICATE_TIMESTAMP'
    | 'OUT_OF_ORDER'
    | 'INVALID_SYMBOL';

  severity: 'WARNING' | 'ERROR';

  message: string;
  timestamp?: string;
}

export interface DataQualityResult {
  valid: boolean;
  score: number;
  issues: DataQualityIssue[];
}
