import { Injectable } from '@nestjs/common';
import {
  SectorAnalysisInput,
  SectorAvailability,
  SectorBreadth,
  SectorDefinition,
  SectorIntelligenceResult,
  SectorObservation,
  SectorPerformance,
} from './sector-intelligence.types';

interface ObservationSeries {
  readonly first: SectorObservation;
  readonly last: SectorObservation;
  readonly returnPercent: number;
}

function symbol(value: string): string {
  return value.trim().toUpperCase();
}

function normalizedSeries(
  observations: readonly SectorObservation[] | undefined,
  label: string,
  warnings: string[],
): ObservationSeries | null {
  const seen = new Set<string>();
  const valid: SectorObservation[] = [];
  for (const observation of observations ?? []) {
    const timestamp = new Date(observation?.timestamp);
    if (
      !observation ||
      Number.isNaN(timestamp.valueOf()) ||
      !Number.isFinite(observation.close) ||
      observation.close <= 0 ||
      !observation.source?.trim()
    ) {
      warnings.push(`${label} has an invalid observation that was excluded.`);
      continue;
    }
    const key = timestamp.toISOString();
    if (seen.has(key)) {
      warnings.push(`${label} has a duplicate timestamp that was excluded.`);
      continue;
    }
    seen.add(key);
    valid.push({
      ...observation,
      timestamp: key,
      source: observation.source.trim(),
    });
  }
  valid.sort(
    (left, right) =>
      new Date(left.timestamp).valueOf() - new Date(right.timestamp).valueOf(),
  );
  if (valid.length < 2) return null;
  const first = valid[0];
  const last = valid.at(-1) as SectorObservation;
  return {
    first,
    last,
    returnPercent: ((last.close - first.close) / first.close) * 100,
  };
}

function rounded(value: number): number {
  return Number(value.toFixed(6));
}

@Injectable()
export class SectorIntelligenceService {
  analyze(input?: SectorAnalysisInput): SectorIntelligenceResult {
    const warnings: string[] = [];
    if (!input || !input.sectors?.length) return this.unavailable(warnings);
    const benchmark = normalizedSeries(
      input.benchmarkObservations,
      'Benchmark',
      warnings,
    );
    if (!benchmark)
      warnings.push(
        'Benchmark has insufficient valid observations for relative strength.',
      );

    const performances: SectorPerformance[] = [];
    const breadth: SectorBreadth[] = [];
    for (const sector of input.sectors) {
      const analysis = this.analyzeSector(
        sector,
        input.constituentObservations,
        benchmark,
        warnings,
      );
      performances.push(analysis.performance);
      breadth.push(analysis.breadth);
    }

    const ranked = [...performances]
      .filter((performance) => performance.returnPercent !== null)
      .sort(
        (left, right) =>
          (right.relativeStrengthPercent ?? Number.NEGATIVE_INFINITY) -
            (left.relativeStrengthPercent ?? Number.NEGATIVE_INFINITY) ||
          left.sectorId.localeCompare(right.sectorId),
      );
    const valid = performances.filter(
      (performance) => performance.returnPercent !== null,
    ).length;
    const availability: SectorAvailability =
      valid === 0
        ? 'UNAVAILABLE'
        : valid === performances.length
          ? 'AVAILABLE'
          : 'PARTIAL';
    const evidence = ranked.map(
      (performance) =>
        `${performance.sectorId}: ${performance.returnPercent}% return, ${performance.relativeStrengthPercent}% relative to benchmark using ${performance.methodology}.`,
    );
    const rotation =
      ranked.length > 1
        ? [
            'Leadership ranking is based on the supplied analysis window; rotation requires comparable prior windows.',
          ]
        : ['Insufficient sector coverage to assess rotation.'];

    return {
      version: 'SECTOR-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability,
      performances,
      breadth,
      rankings: ranked.map((performance) => performance.sectorId),
      rotation,
      evidence,
      warnings,
    };
  }

  private analyzeSector(
    sector: SectorDefinition,
    observations: SectorAnalysisInput['constituentObservations'],
    benchmark: ObservationSeries | null,
    warnings: string[],
  ): { performance: SectorPerformance; breadth: SectorBreadth } {
    const sectorId = sector.id?.trim();
    if (!sectorId || !sector.constituents?.length) {
      warnings.push(
        'A sector definition is missing an identifier or constituents.',
      );
      return this.emptySector(sectorId || 'UNKNOWN');
    }
    const unique = new Set<string>();
    const series: Array<{
      readonly symbol: string;
      readonly result: ObservationSeries;
    }> = [];
    for (const constituent of sector.constituents) {
      const constituentSymbol = symbol(constituent?.symbol ?? '');
      if (!constituentSymbol || unique.has(constituentSymbol)) {
        warnings.push(
          `${sectorId} has a duplicate or invalid constituent symbol.`,
        );
        continue;
      }
      unique.add(constituentSymbol);
      const result = normalizedSeries(
        observations[constituentSymbol] ?? observations[constituent.symbol],
        constituentSymbol,
        warnings,
      );
      if (result) series.push({ symbol: constituentSymbol, result });
      else
        warnings.push(
          `${sectorId}/${constituentSymbol} has insufficient valid prices and is excluded from breadth.`,
        );
    }
    const weights = this.weights(
      sector,
      series.map((item) => item.symbol),
      warnings,
    );
    const methodology = weights
      ? 'SUPPLIED_WEIGHTS'
      : series.length > 0
        ? 'EQUAL_WEIGHTED'
        : 'UNAVAILABLE';
    const returnPercent =
      series.length === 0
        ? null
        : rounded(
            series.reduce(
              (sum, item) =>
                sum +
                item.result.returnPercent *
                  (weights?.[item.symbol] ?? 1 / series.length),
              0,
            ),
          );
    const relativeStrengthPercent =
      returnPercent === null || !benchmark
        ? null
        : rounded(returnPercent - benchmark.returnPercent);
    const contributions =
      returnPercent === null
        ? []
        : series.map((item) =>
            Math.abs(
              item.result.returnPercent *
                (weights?.[item.symbol] ?? 1 / series.length),
            ),
          );
    const totalContribution = contributions.reduce(
      (sum, value) => sum + value,
      0,
    );
    const concentrationPercent =
      totalContribution === 0
        ? null
        : rounded((Math.max(...contributions) / totalContribution) * 100);
    const advancing = series.filter(
      (item) => item.result.returnPercent > 0,
    ).length;
    const declining = series.filter(
      (item) => item.result.returnPercent < 0,
    ).length;
    const unchanged = series.length - advancing - declining;
    return {
      performance: {
        sectorId,
        returnPercent,
        relativeStrengthPercent,
        windowStart: series[0]?.result.first.timestamp ?? null,
        windowEnd: series[0]?.result.last.timestamp ?? null,
        methodology,
        concentrationPercent,
      },
      breadth: {
        sectorId,
        advancing,
        declining,
        unchanged,
        validConstituents: series.length,
        participationPercent:
          series.length === 0
            ? null
            : rounded((advancing / series.length) * 100),
      },
    };
  }

  private weights(
    sector: SectorDefinition,
    symbols: readonly string[],
    warnings: string[],
  ): Record<string, number> | null {
    if (!sector.weights) return null;
    const weights = Object.entries(sector.weights).reduce<
      Record<string, number>
    >((result, [key, value]) => {
      result[symbol(key)] = value;
      return result;
    }, {});
    const total = symbols.reduce(
      (sum, item) => sum + (weights[item] ?? Number.NaN),
      0,
    );
    if (
      symbols.some(
        (item) => !Number.isFinite(weights[item]) || weights[item] < 0,
      ) ||
      Math.abs(total - 1) > 0.0001
    ) {
      warnings.push(
        `${sector.id} has invalid supplied weights; equal weighting was used.`,
      );
      return null;
    }
    return weights;
  }

  private emptySector(sectorId: string): {
    performance: SectorPerformance;
    breadth: SectorBreadth;
  } {
    return {
      performance: {
        sectorId,
        returnPercent: null,
        relativeStrengthPercent: null,
        windowStart: null,
        windowEnd: null,
        methodology: 'UNAVAILABLE',
        concentrationPercent: null,
      },
      breadth: {
        sectorId,
        advancing: 0,
        declining: 0,
        unchanged: 0,
        validConstituents: 0,
        participationPercent: null,
      },
    };
  }

  private unavailable(warnings: string[]): SectorIntelligenceResult {
    if (warnings.length === 0) warnings.push('No sector data was supplied.');
    return {
      version: 'SECTOR-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability: 'UNAVAILABLE',
      performances: [],
      breadth: [],
      rankings: [],
      rotation: [],
      evidence: [],
      warnings,
    };
  }
}
