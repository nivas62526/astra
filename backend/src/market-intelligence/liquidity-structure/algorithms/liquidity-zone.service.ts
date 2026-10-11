import { Injectable } from '@nestjs/common';

import type { SupportResistanceZone } from '../../technical/support-resistance/support-resistance.types';
import type { FibonacciIntelligenceResult } from '../../technical/fibonacci/intelligence/fibonacci-intelligence.types';
import type {
  LiquidityStructureSwing,
  LiquidityZone,
  PotentialLiquidityArea,
} from '../liquidity-structure.types';

interface RawZone {
  readonly type: 'SUPPORT' | 'RESISTANCE';
  readonly lower: number;
  readonly upper: number;
  readonly center: number;
  readonly touches: number;
  readonly strength: number;
  readonly source: 'SUPPORT_RESISTANCE' | 'FIBONACCI';
}

@Injectable()
export class LiquidityZoneService {
  zones(
    supportResistance: readonly SupportResistanceZone[],
    fibonacci: FibonacciIntelligenceResult | null | undefined,
    currentPrice: number,
    relativeVolume: number | null,
    tolerancePercentage: number,
  ): LiquidityZone[] {
    const raw: RawZone[] = [
      ...supportResistance.map((zone) => ({
        type: zone.type,
        lower: zone.lower,
        upper: zone.upper,
        center: zone.center,
        touches: zone.touches,
        strength: zone.strength,
        source: 'SUPPORT_RESISTANCE' as const,
      })),
      ...(fibonacci?.zones.zones.map((zone) => ({
        type:
          zone.direction === 'BULLISH'
            ? ('SUPPORT' as const)
            : zone.direction === 'BEARISH'
              ? ('RESISTANCE' as const)
              : ('SUPPORT' as const),
        lower: zone.lowerPrice,
        upper: zone.upperPrice,
        center: zone.centerPrice,
        touches: 0,
        strength: zone.strength,
        source: 'FIBONACCI' as const,
      })) ?? []),
    ].sort(
      (left, right) =>
        left.center - right.center || left.source.localeCompare(right.source),
    );
    const groups: RawZone[][] = [];
    for (const zone of raw) {
      const group = groups.find((existing) =>
        this.close(existing[0].center, zone.center, tolerancePercentage),
      );
      if (group) group.push(zone);
      else groups.push([zone]);
    }
    return groups.map((group, index) => {
      const lower = Math.min(...group.map((zone) => zone.lower));
      const upper = Math.max(...group.map((zone) => zone.upper));
      const sources = [
        ...new Set(group.map((zone) => zone.source)),
      ].sort() as LiquidityZone['sources'];
      const types = new Set(group.map((zone) => zone.type));
      const type = types.size === 1 ? group[0].type : 'MIXED';
      const touches = group.reduce((sum, zone) => sum + zone.touches, 0);
      const lifecycle =
        type === 'SUPPORT' && currentPrice < lower
          ? 'BROKEN'
          : type === 'RESISTANCE' && currentPrice > upper
            ? 'BROKEN'
            : currentPrice >= lower && currentPrice <= upper
              ? 'TESTED'
              : 'ACTIVE';
      return {
        id: `zone-${index + 1}`,
        type,
        lower: this.round(lower),
        upper: this.round(upper),
        center: this.round((lower + upper) / 2),
        lifecycle,
        touchCount: touches,
        score: this.score(touches, group, sources.length, relativeVolume),
        sources,
        sharedDependency: 'NORMALIZED_CANDLES',
      };
    });
  }

  equalAreas(
    swings: readonly LiquidityStructureSwing[],
    tickSize: number | undefined,
    tolerancePercentage: number,
  ): PotentialLiquidityArea[] {
    const confirmed = swings.filter((swing) => swing.state === 'CONFIRMED');
    return (['HIGH', 'LOW'] as const).flatMap((type) => {
      const groups: LiquidityStructureSwing[][] = [];
      for (const swing of confirmed.filter((item) => item.type === type)) {
        const tolerance = tickSize ?? swing.price * (tolerancePercentage / 100);
        const group = groups.find(
          (existing) => Math.abs(existing[0].price - swing.price) <= tolerance,
        );
        if (group) group.push(swing);
        else groups.push([swing]);
      }
      return groups
        .filter((group) => group.length >= 2)
        .map((group) => {
          const prices = group.map((swing) => swing.price);
          const center =
            prices.reduce((sum, price) => sum + price, 0) / prices.length;
          const tolerance = tickSize ?? center * (tolerancePercentage / 100);
          return {
            id: `liquidity-${type.toLowerCase()}-${group[0].id}`,
            type: type === 'HIGH' ? 'EQUAL_HIGHS' : 'EQUAL_LOWS',
            lower: this.round(Math.min(...prices)),
            upper: this.round(Math.max(...prices)),
            swingIds: group.map((swing) => swing.id),
            tolerance: this.round(tolerance),
            caveat:
              'Candle-derived equal levels are potential liquidity areas, not evidence of resting orders.',
          };
        });
    });
  }

  private close(
    left: number,
    right: number,
    tolerancePercentage: number,
  ): boolean {
    return (
      Math.abs(left - right) <=
      Math.max(left, right) * (tolerancePercentage / 100)
    );
  }

  private score(
    touches: number,
    group: readonly RawZone[],
    sourceCount: number,
    relativeVolume: number | null,
  ): number {
    const touch = Math.min(40, touches * 10);
    const sourceStrength = Math.min(
      25,
      Math.max(...group.map((zone) => zone.strength)) * 0.25,
    );
    const volume = relativeVolume !== null && relativeVolume > 1 ? 15 : 0;
    const confluence = Math.min(20, sourceCount * 10);
    return this.round(
      Math.min(100, touch + sourceStrength + volume + confluence),
    );
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}
