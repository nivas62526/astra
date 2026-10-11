import { Injectable } from '@nestjs/common';

import { MarketSnapshot } from '../../domain/market.types';
import {
  CmfFeatures,
  MfiFeatures,
  ObvFeatures,
  RelativeVolumeFeatures,
  VolumeFeatures,
  VolumeFlow,
  VolumePriceDivergenceFeatures,
  VolumeSmaFeatures,
} from './volume.types';

@Injectable()
export class VolumeService {
  calculate(
    snapshot: MarketSnapshot,
    options: {
      volumeSmaPeriod?: number;
      relativeVolumePeriod?: number;
      mfiPeriod?: number;
      cmfPeriod?: number;
    } = {},
  ): VolumeFeatures {
    const volumeSmaPeriod =
      this.normalizePeriod(
        options.volumeSmaPeriod ?? 20,
      );

    const relativeVolumePeriod =
      this.normalizePeriod(
        options.relativeVolumePeriod ?? 20,
      );

    const mfiPeriod = this.normalizePeriod(
      options.mfiPeriod ?? 14,
    );

    const cmfPeriod = this.normalizePeriod(
      options.cmfPeriod ?? 20,
    );

    return {
      volumeSma: this.calculateVolumeSma(
        snapshot,
        volumeSmaPeriod,
      ),

      relativeVolume:
        this.calculateRelativeVolume(
          snapshot,
          relativeVolumePeriod,
        ),

      obv: this.calculateObv(snapshot),

      mfi: this.calculateMfi(
        snapshot,
        mfiPeriod,
      ),

      cmf: this.calculateCmf(
        snapshot,
        cmfPeriod,
      ),

      divergence:
        this.calculateVolumePriceDivergence(
          snapshot,
        ),
    };
  }

  private calculateVolumeSma(
    snapshot: MarketSnapshot,
    period: number,
  ): VolumeSmaFeatures {
    const volumes = snapshot.candles.map(
      (candle) => candle.volume,
    );

    if (volumes.length < period) {
      return {
        period,
        value: null,
      };
    }

    return {
      period,
      value: this.round(
        this.average(
          volumes.slice(volumes.length - period),
        ),
      ),
    };
  }

  private calculateRelativeVolume(
    snapshot: MarketSnapshot,
    period: number,
  ): RelativeVolumeFeatures {
    const volumes = snapshot.candles.map(
      (candle) => candle.volume,
    );

    if (volumes.length <= period) {
      return {
        period,
        value: null,
        direction: null,
      };
    }

    const current =
      volumes[volumes.length - 1];

    const historical = volumes.slice(
      volumes.length - 1 - period,
      volumes.length - 1,
    );

    const average = this.average(historical);

    if (average === 0) {
      return {
        period,
        value: null,
        direction: null,
      };
    }

    const value = current / average;

    return {
      period,
      value: this.round(value),
      direction:
        value > 1
          ? 'INCREASING'
          : value < 1
            ? 'DECREASING'
            : 'NEUTRAL',
    };
  }

  private calculateObv(
    snapshot: MarketSnapshot,
  ): ObvFeatures {
    const candles = snapshot.candles;

    if (candles.length < 2) {
      return {
        value: null,
        direction: null,
      };
    }

    let obv = 0;

    for (
      let index = 1;
      index < candles.length;
      index += 1
    ) {
      const previous =
        candles[index - 1];

      const current = candles[index];

      if (current.close > previous.close) {
        obv += current.volume;
      } else if (
        current.close < previous.close
      ) {
        obv -= current.volume;
      }
    }

    const first = candles[0].close;
    const last =
      candles[candles.length - 1].close;

    return {
      value: this.round(obv),
      direction:
        last > first
          ? 'INCREASING'
          : last < first
            ? 'DECREASING'
            : 'NEUTRAL',
    };
  }

  private calculateMfi(
    snapshot: MarketSnapshot,
    period: number,
  ): MfiFeatures {
    const candles = snapshot.candles;

    if (candles.length <= period) {
      return {
        period,
        value: null,
        flow: null,
      };
    }

    const positiveFlow: number[] = [];
    const negativeFlow: number[] = [];

    for (
      let index = 1;
      index < candles.length;
      index += 1
    ) {
      const previous = candles[index - 1];
      const current = candles[index];

      const previousTypical =
        this.typicalPrice(previous);

      const currentTypical =
        this.typicalPrice(current);

      const rawMoneyFlow =
        currentTypical * current.volume;

      if (currentTypical > previousTypical) {
        positiveFlow.push(rawMoneyFlow);
        negativeFlow.push(0);
      } else if (
        currentTypical < previousTypical
      ) {
        positiveFlow.push(0);
        negativeFlow.push(rawMoneyFlow);
      } else {
        positiveFlow.push(0);
        negativeFlow.push(0);
      }
    }

    const positiveWindow =
      positiveFlow.slice(
        positiveFlow.length - period,
      );

    const negativeWindow =
      negativeFlow.slice(
        negativeFlow.length - period,
      );

    const positive =
      this.sum(positiveWindow);

    const negative =
      this.sum(negativeWindow);

    let value: number;

    if (negative === 0) {
      value = positive === 0 ? 50 : 100;
    } else {
      const moneyRatio =
        positive / negative;

      value =
        100 -
        100 / (1 + moneyRatio);
    }

    return {
      period,
      value: this.round(value),
      flow: this.moneyFlow(value),
    };
  }

  private calculateCmf(
    snapshot: MarketSnapshot,
    period: number,
  ): CmfFeatures {
    const candles = snapshot.candles;

    if (candles.length < period) {
      return {
        period,
        value: null,
        flow: null,
      };
    }

    const window = candles.slice(
      candles.length - period,
    );

    let moneyFlowVolume = 0;
    let volume = 0;

    for (const candle of window) {
      const range =
        candle.high - candle.low;

      const multiplier =
        range === 0
          ? 0
          : ((candle.close -
              candle.low) -
              (candle.high -
                candle.close)) /
            range;

      moneyFlowVolume +=
        multiplier * candle.volume;

      volume += candle.volume;
    }

    if (volume === 0) {
      return {
        period,
        value: 0,
        flow: 'NEUTRAL',
      };
    }

    const value =
      moneyFlowVolume / volume;

    return {
      period,
      value: this.round(value),
      flow:
        value > 0
          ? 'ACCUMULATION'
          : value < 0
            ? 'DISTRIBUTION'
            : 'NEUTRAL',
    };
  }

  private calculateVolumePriceDivergence(
    snapshot: MarketSnapshot,
  ): VolumePriceDivergenceFeatures {
    const candles = snapshot.candles;

    if (candles.length < 6) {
      return {
        detected: false,
        direction: 'NONE',
        strength: 0,
      };
    }

    const midpoint =
      Math.floor(candles.length / 2);

    const firstHalf = candles.slice(
      0,
      midpoint,
    );

    const secondHalf = candles.slice(
      midpoint,
    );

    const firstPrice =
      firstHalf[firstHalf.length - 1].close -
      firstHalf[0].close;

    const secondPrice =
      secondHalf[secondHalf.length - 1].close -
      secondHalf[0].close;

    const firstVolume =
      this.average(
        firstHalf.map(
          (candle) => candle.volume,
        ),
      );

    const secondVolume =
      this.average(
        secondHalf.map(
          (candle) => candle.volume,
        ),
      );

    if (
      firstVolume === 0 ||
      secondVolume === 0
    ) {
      return {
        detected: false,
        direction: 'NONE',
        strength: 0,
      };
    }

    const priceDirection =
      Math.sign(secondPrice);

    const volumeDirection =
      Math.sign(
        secondVolume - firstVolume,
      );

    const bearish =
      priceDirection > 0 &&
      volumeDirection < 0;

    const bullish =
      priceDirection < 0 &&
      volumeDirection > 0;

    const difference =
      Math.abs(
        secondVolume - firstVolume,
      ) / firstVolume;

    const strength = Math.min(
      100,
      this.round(difference * 100),
    );

    if (bearish) {
      return {
        detected: true,
        direction: 'BEARISH',
        strength,
      };
    }

    if (bullish) {
      return {
        detected: true,
        direction: 'BULLISH',
        strength,
      };
    }

    return {
      detected: false,
      direction: 'NONE',
      strength: 0,
    };
  }

  private typicalPrice(
    candle: MarketSnapshot['candles'][number],
  ): number {
    return (
      candle.high +
      candle.low +
      candle.close
    ) / 3;
  }

  private moneyFlow(
    value: number,
  ): VolumeFlow {
    if (value >= 50) {
      return 'ACCUMULATION';
    }

    if (value <= 50) {
      return 'DISTRIBUTION';
    }

    return 'NEUTRAL';
  }

  private normalizePeriod(
    period: number,
  ): number {
    if (
      !Number.isInteger(period) ||
      period <= 0
    ) {
      throw new Error(
        'Volume indicator periods must be positive integers.',
      );
    }

    return period;
  }

  private average(values: number[]): number {
    if (values.length === 0) {
      return 0;
    }

    return (
      this.sum(values) /
      values.length
    );
  }

  private sum(values: number[]): number {
    return values.reduce(
      (total, value) => total + value,
      0,
    );
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}

