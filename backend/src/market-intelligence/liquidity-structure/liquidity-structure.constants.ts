import type { LiquidityStructureConfiguration } from './liquidity-structure.types';

export const LIQUIDITY_STRUCTURE_ALGORITHM_VERSION = 'LMSE-1.0' as const;

export const DEFAULT_LIQUIDITY_STRUCTURE_CONFIGURATION: Required<LiquidityStructureConfiguration> =
  {
    leftBars: 2,
    rightBars: 2,
    equalityTolerancePercentage: 0.15,
    closeBufferPercentage: 0.1,
  };
