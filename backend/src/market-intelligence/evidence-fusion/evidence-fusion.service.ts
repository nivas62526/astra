import { Injectable } from '@nestjs/common';

import { ConflictResolutionService } from '../pattern-intelligence/decision/conflict-resolution.service';
import type {
  EvidenceCategory,
  EvidenceDirection,
  EvidenceSignal,
} from '../pattern-intelligence/decision/decision-model.types';
import { EvidenceNormalizer } from '../pattern-intelligence/decision/evidence-normalizer';
import { SignalFusionService } from '../pattern-intelligence/decision/signal-fusion.service';
import type {
  FusedEvidenceItem,
  EvidenceFusionRequest,
  EvidenceFusionResult,
} from './evidence-fusion.types';

interface Candidate {
  readonly id: string;
  readonly source: string;
  readonly family: string;
  readonly category: EvidenceCategory;
  readonly direction: EvidenceDirection;
  readonly strength: number;
  readonly confidence: number;
  readonly reliability: number;
  readonly dataQuality: number;
  readonly timestamp: string;
  readonly timeframe: string;
  readonly provenance: string;
  readonly dependencyIds: readonly string[];
}

const FAMILY_CAP = 0.75;

@Injectable()
export class EvidenceFusionService {
  private readonly normalizer = new EvidenceNormalizer();
  private readonly signalFusion = new SignalFusionService();
  private readonly conflicts = new ConflictResolutionService();

  analyze(request: EvidenceFusionRequest): EvidenceFusionResult {
    const cutoff = Date.parse(request.asOf);
    if (!Number.isFinite(cutoff))
      return this.failed(
        request,
        'A valid evidence-fusion asOf timestamp is required.',
      );
    const candidates = this.extract(request);
    const excluded: { id: string; reason: string }[] = [];
    const exact = new Map<string, Candidate>();
    for (const candidate of candidates) {
      if (!Number.isFinite(Date.parse(candidate.timestamp))) {
        excluded.push({
          id: candidate.id,
          reason: 'Evidence timestamp is invalid.',
        });
      } else if (Date.parse(candidate.timestamp) > cutoff) {
        excluded.push({
          id: candidate.id,
          reason: 'Evidence became available after the asOf cutoff.',
        });
      } else if (exact.has(candidate.id)) {
        excluded.push({
          id: candidate.id,
          reason: 'Exact duplicate evidence ID.',
        });
      } else {
        exact.set(candidate.id, candidate);
      }
    }
    const dependencyRepresentatives = new Map<string, Candidate>();
    for (const candidate of [...exact.values()].sort((a, b) =>
      a.id.localeCompare(b.id),
    )) {
      const key = [...candidate.dependencyIds].sort().join('|');
      const previous = dependencyRepresentatives.get(key);
      if (
        !previous ||
        this.weight(candidate) > this.weight(previous) ||
        (this.weight(candidate) === this.weight(previous) &&
          candidate.id < previous.id)
      ) {
        if (previous)
          excluded.push({
            id: previous.id,
            reason: `Dependent on the same underlying evidence as ${candidate.id}.`,
          });
        dependencyRepresentatives.set(key, candidate);
      } else {
        excluded.push({
          id: candidate.id,
          reason: `Dependent on the same underlying evidence as ${previous.id}.`,
        });
      }
    }
    const selected = this.applyFamilyCaps(
      [...dependencyRepresentatives.values()].sort((left, right) =>
        left.id.localeCompare(right.id),
      ),
    );
    const normalized = selected.map((candidate) =>
      this.normalizer.normalize(candidate),
    );
    normalized.forEach((result, index) =>
      result.issues.forEach((issue) =>
        excluded.push({
          id: selected[index].id,
          reason: `Normalization: ${issue}`,
        }),
      ),
    );
    const evidence = normalized.map((result, index) =>
      this.item(result.evidence, selected[index], cutoff),
    );
    const signals = evidence.map((item) => item.signal);
    const fused = this.signalFusion.fuse(signals);
    const contradictions = this.conflicts.resolve(signals);
    const missingSources = this.missingSources(request);
    const limitations = [
      ...(missingSources.length
        ? ['One or more upstream sources are unavailable or partial.']
        : []),
      ...(evidence.some((item) => item.signal.direction === 'UNKNOWN')
        ? [
            'Unknown-direction evidence was preserved but excluded from the directional balance.',
          ]
        : []),
      ...(excluded.length
        ? [
            'Some evidence was excluded or dependency-adjusted; see excludedEvidence.',
          ]
        : []),
    ];
    const directional = fused.bullishScore + fused.bearishScore;
    const balance =
      directional === 0
        ? null
        : this.round(
            (100 * (fused.bullishScore - fused.bearishScore)) / directional,
          );
    const assessment = this.assessment(
      balance,
      contradictions.length > 0 ? contradictions[0].severity : 0,
      directional,
    );
    return {
      version: 'EFE-1.0',
      analyzedAt: new Date().toISOString(),
      status:
        missingSources.length || limitations.length > 0
          ? 'DEGRADED'
          : 'SUCCESS',
      assessment,
      directionalBalance: balance,
      evidenceTotals: {
        bullish: this.round(fused.bullishScore),
        bearish: this.round(fused.bearishScore),
        neutralCount: signals.filter((signal) => signal.direction === 'NEUTRAL')
          .length,
        unknownCount: signals.filter((signal) => signal.direction === 'UNKNOWN')
          .length,
      },
      evidence,
      excludedEvidence: excluded.sort(
        (a, b) => a.id.localeCompare(b.id) || a.reason.localeCompare(b.reason),
      ),
      unresolvedConflicts: contradictions.map((item) => item.explanation),
      dependencies: [
        ...new Set(evidence.flatMap((item) => item.dependencyIds)),
      ].sort(),
      missingSources,
      limitations,
      provenance: {
        requestId: request.requestId,
        asOf: request.asOf,
        methodologyVersion: 'EFE-1.0',
        sourceReferences: evidence.map((item) => item.sourceReference).sort(),
      },
    };
  }

  private extract(request: EvidenceFusionRequest): Candidate[] {
    const at = request.asOf;
    const candidates: Candidate[] = [];
    const add = (candidate: Candidate) => candidates.push(candidate);
    if (request.regime)
      add(
        this.candidate(
          'regime',
          'MARKET_REGIME',
          'REGIME',
          request.regime.trend,
          request.regime.confidence / 100,
          at,
          'market-regime',
          ['NORMALIZED_CANDLES'],
        ),
      );
    if (request.technical) {
      const technical = request.technical;
      add(
        this.candidate(
          'technical-structure',
          'TECHNICAL',
          'MARKET_STRUCTURE',
          technical.marketStructure.bias === 'BULLISH'
            ? 'BULLISH'
            : technical.marketStructure.bias === 'BEARISH'
              ? 'BEARISH'
              : 'NEUTRAL',
          technical.marketStructure.confidence / 100,
          technical.analyzedAt,
          technical.interval,
          ['NORMALIZED_CANDLES'],
        ),
      );
      const momentum = technical.momentum.rsi.direction ?? 'UNKNOWN';
      add(
        this.candidate(
          'technical-rsi',
          'TECHNICAL',
          'TECHNICAL',
          momentum,
          0.5,
          technical.analyzedAt,
          technical.interval,
          ['NORMALIZED_CANDLES'],
        ),
      );
    }
    if (request.news)
      for (const article of request.news.articles)
        add(
          this.candidate(
            `news-${article.articleId}`,
            'NEWS',
            'CONTEXTUAL',
            article.sentiment === 'POSITIVE'
              ? 'BULLISH'
              : article.sentiment === 'NEGATIVE'
                ? 'BEARISH'
                : article.sentiment === 'NEUTRAL'
                  ? 'NEUTRAL'
                  : 'UNKNOWN',
            article.relevanceScore,
            article.publishedAt,
            'NEWS',
            [article.articleId],
          ),
        );
    if (request.macro)
      for (const item of request.macro.evidence)
        add(
          this.candidate(
            `macro-${item.indicatorId}`,
            'MACRO',
            'CONTEXTUAL',
            item.category === 'GROWTH' || item.category === 'EMPLOYMENT'
              ? 'BULLISH'
              : item.category === 'INFLATION' ||
                  item.category === 'INTEREST_RATE'
                ? 'BEARISH'
                : 'UNKNOWN',
            item.freshness === 'FRESH' ? 0.6 : 0.25,
            item.publishedAt,
            'MACRO',
            [item.indicatorId],
          ),
        );
    if (request.sector)
      for (const item of request.sector.performances)
        if (item.returnPercent !== null)
          add(
            this.candidate(
              `sector-${item.sectorId}`,
              'SECTOR',
              'CONTEXTUAL',
              item.returnPercent > 0
                ? 'BULLISH'
                : item.returnPercent < 0
                  ? 'BEARISH'
                  : 'NEUTRAL',
              0.5,
              item.windowEnd ?? at,
              'SECTOR',
              [item.sectorId],
            ),
          );
    if (request.knowledgeContext)
      add(
        this.candidate(
          'kce-situation',
          'KCE',
          'CONTEXTUAL',
          request.knowledgeContext.situation.direction === 'BULLISH'
            ? 'BULLISH'
            : request.knowledgeContext.situation.direction === 'BEARISH'
              ? 'BEARISH'
              : request.knowledgeContext.situation.direction === 'SIDEWAYS'
                ? 'NEUTRAL'
                : 'UNKNOWN',
          0.55,
          request.knowledgeContext.analyzedAt,
          request.knowledgeContext.snapshot.technicalTimeframe ?? 'CONTEXT',
          request.knowledgeContext.evidence.map(
            (item) => item.provenance.sourceId,
          ),
        ),
      );
    if (request.liquidityStructure)
      add(
        this.candidate(
          'liquidity-structure',
          'LIQUIDITY_STRUCTURE',
          'MARKET_STRUCTURE',
          request.liquidityStructure.structureSummary.bias === 'BULLISH'
            ? 'BULLISH'
            : request.liquidityStructure.structureSummary.bias === 'BEARISH'
              ? 'BEARISH'
              : request.liquidityStructure.structureSummary.bias === 'RANGE'
                ? 'NEUTRAL'
                : 'UNKNOWN',
          0.6,
          request.liquidityStructure.provenance.asOf ?? at,
          request.liquidityStructure.provenance.interval,
          ['NORMALIZED_CANDLES'],
        ),
      );
    if (request.historicalSimilarity)
      add(
        this.candidate(
          'historical-similarity',
          'HISTORICAL_SIMILARITY',
          'HISTORICAL',
          'UNKNOWN',
          request.historicalSimilarity.matches.length ? 0.4 : 0,
          request.historicalSimilarity.analyzedAt,
          'HISTORICAL',
          request.historicalSimilarity.matches.map(
            (item) => item.sourceRecordId,
          ),
        ),
      );
    if (request.fundamental)
      add(
        this.candidate(
          'fundamental-observation',
          'FUNDAMENTAL',
          'CONTEXTUAL',
          'UNKNOWN',
          request.fundamental.availability === 'AVAILABLE' ? 0.6 : 0.2,
          request.fundamental.analyzedAt,
          request.fundamental.reportingPeriod ?? 'FUNDAMENTAL',
          [request.fundamental.source ?? 'FUNDAMENTAL'],
        ),
      );
    if (request.intermarket)
      for (const signal of request.intermarket.signals)
        add(
          this.candidate(
            `intermarket-${signal.relatedSymbol}`,
            'INTERMARKET',
            'CONTEXTUAL',
            signal.state === 'NEUTRAL' ? 'NEUTRAL' : 'UNKNOWN',
            0.35,
            at,
            'INTERMARKET',
            [signal.relatedSymbol],
          ),
        );
    return candidates;
  }

  private candidate(
    id: string,
    family: string,
    category: EvidenceCategory,
    direction: EvidenceDirection,
    strength: number,
    timestamp: string,
    timeframe: string,
    dependencies: readonly string[],
  ): Candidate {
    return {
      id,
      source: family,
      family,
      category,
      direction,
      strength: this.score(strength),
      confidence: 0.8,
      reliability: 0.8,
      dataQuality: 0.8,
      timestamp,
      timeframe,
      provenance: JSON.stringify({ source: family, id, dependencies }),
      dependencyIds: dependencies.length ? dependencies : [`UNKNOWN:${id}`],
    };
  }

  private applyFamilyCaps(candidates: Candidate[]): Candidate[] {
    const totals = new Map<string, number>();
    candidates.forEach((candidate) =>
      totals.set(
        candidate.family,
        (totals.get(candidate.family) ?? 0) + this.weight(candidate),
      ),
    );
    return candidates.map((candidate) => {
      const total = totals.get(candidate.family) ?? 0;
      const factor = total > FAMILY_CAP ? FAMILY_CAP / total : 1;
      return { ...candidate, strength: candidate.strength * factor };
    });
  }

  private item(
    signal: EvidenceSignal,
    candidate: Candidate,
    cutoff: number,
  ): FusedEvidenceItem {
    const ageDays = Math.max(
      0,
      (cutoff - Date.parse(candidate.timestamp)) / 86_400_000,
    );
    const freshness = this.round(
      1 /
        (1 +
          ageDays /
            (candidate.family === 'MACRO' || candidate.family === 'FUNDAMENTAL'
              ? 90
              : 7)),
    );
    return {
      signal: {
        ...signal,
        reliability: this.score(signal.reliability * freshness),
      },
      sourceFamily: candidate.family,
      dependencyIds: candidate.dependencyIds,
      availableAt: candidate.timestamp,
      freshness,
      sourceReference: candidate.id,
    };
  }

  private assessment(
    balance: number | null,
    conflict: number,
    directional: number,
  ): EvidenceFusionResult['assessment'] {
    if (directional === 0 || balance === null) return 'INSUFFICIENT_EVIDENCE';
    if (conflict >= 0.5) return 'CONFLICTED';
    if (Math.abs(balance) < 15) return 'BALANCED';
    return balance > 0 ? 'BULLISH_LEAN' : 'BEARISH_LEAN';
  }

  private missingSources(request: EvidenceFusionRequest): string[] {
    return [
      !request.technical && 'TECHNICAL',
      !request.fundamental && 'FUNDAMENTAL',
      !request.news && 'NEWS',
      !request.macro && 'MACRO',
      !request.intermarket && 'INTERMARKET',
      !request.sector && 'SECTOR',
      !request.knowledgeContext && 'KCE',
      !request.historicalSimilarity && 'HISTORICAL_SIMILARITY',
      !request.liquidityStructure && 'LIQUIDITY_STRUCTURE',
    ].filter((item): item is string => Boolean(item));
  }

  private failed(
    request: EvidenceFusionRequest,
    limitation: string,
  ): EvidenceFusionResult {
    return {
      version: 'EFE-1.0',
      analyzedAt: new Date().toISOString(),
      status: 'FAILED',
      assessment: 'INSUFFICIENT_EVIDENCE',
      directionalBalance: null,
      evidenceTotals: {
        bullish: 0,
        bearish: 0,
        neutralCount: 0,
        unknownCount: 0,
      },
      evidence: [],
      excludedEvidence: [],
      unresolvedConflicts: [],
      dependencies: [],
      missingSources: [],
      limitations: [limitation],
      provenance: {
        requestId: request.requestId,
        asOf: request.asOf,
        methodologyVersion: 'EFE-1.0',
        sourceReferences: [],
      },
    };
  }

  private score(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  }
  private weight(candidate: Candidate): number {
    return (
      candidate.strength *
      candidate.confidence *
      candidate.reliability *
      candidate.dataQuality
    );
  }
  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}
