import { Inject, Injectable } from '@nestjs/common';
import { ContextBuilderService } from './context/context-builder.service';
import { EvidenceLinkerService } from './evidence/evidence-linker.service';
import {
  ContextAvailability,
  ContextEvidence,
  KnowledgeContextRequest,
  KnowledgeContextResult,
  KnowledgeRetrievalResult,
} from './knowledge-context.types';
import { KNOWLEDGE_RETRIEVAL_PORT } from './retrieval/knowledge-retrieval.port';
import type { KnowledgeRetrievalPort } from './retrieval/knowledge-retrieval.port';
import { SituationClassifierService } from './classification/situation-classifier.service';

function validTimestamp(value: string): string | null {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.valueOf()) ? null : timestamp.toISOString();
}

@Injectable()
export class KnowledgeContextService {
  constructor(
    private readonly contextBuilder: ContextBuilderService,
    private readonly evidenceLinker: EvidenceLinkerService,
    private readonly classifier: SituationClassifierService,
    @Inject(KNOWLEDGE_RETRIEVAL_PORT)
    private readonly retrievalPort: KnowledgeRetrievalPort,
  ) {}

  async analyze(
    request: KnowledgeContextRequest,
  ): Promise<KnowledgeContextResult> {
    const analysisAt = validTimestamp(request.analysisAt);
    if (!analysisAt) {
      return this.unavailable(request, 'Analysis timestamp must be valid.');
    }
    const normalizedRequest = { ...request, analysisAt };
    const snapshot = this.contextBuilder.build(normalizedRequest);
    const evidence = this.evidence(normalizedRequest);
    const retrieval = await this.retrieve(normalizedRequest);
    const relationships = this.evidenceLinker.link(evidence);
    const situation = this.classifier.classify(
      evidence,
      snapshot.missingStages,
      retrieval.status,
    );
    const warnings = [
      ...snapshot.missingStages.map(
        (stage) =>
          `${stage} is unavailable and contributed no fabricated evidence.`,
      ),
      ...snapshot.staleStages.map(
        (stage) => `${stage} contains stale or asynchronous evidence.`,
      ),
      ...relationships
        .filter((item) => item.type === 'CONTRADICTS')
        .map(
          () => 'Conflicting evidence was preserved for downstream evaluation.',
        ),
    ];
    const limitations = [
      ...(retrieval.note ? [retrieval.note] : []),
      ...(snapshot.staleStages.length > 0
        ? ['Stale evidence is retained with reduced temporal reliability.']
        : []),
      ...(evidence.length === 0
        ? [
            'No usable upstream evidence is available; no market direction was inferred.',
          ]
        : []),
    ];
    const availability: ContextAvailability =
      evidence.length === 0
        ? 'UNAVAILABLE'
        : snapshot.missingStages.length > 0 ||
            snapshot.staleStages.length > 0 ||
            retrieval.status === 'UNAVAILABLE'
          ? 'PARTIAL'
          : 'AVAILABLE';
    return {
      version: 'KCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability,
      snapshot,
      situation,
      evidence,
      relationships,
      retrieval,
      warnings,
      limitations,
    };
  }

  private async retrieve(
    request: KnowledgeContextRequest,
  ): Promise<KnowledgeRetrievalResult> {
    if (request.retrieval?.enabled === false) {
      return {
        status: 'NOT_CONFIGURED',
        items: [],
        note: 'Knowledge retrieval was disabled for this request.',
      };
    }
    try {
      return await this.retrievalPort.retrieve(request);
    } catch {
      return {
        status: 'UNAVAILABLE',
        items: [],
        note: 'Knowledge retrieval failed; current upstream evidence remains available.',
      };
    }
  }

  private evidence(request: KnowledgeContextRequest): ContextEvidence[] {
    const result: ContextEvidence[] = [];
    const subject = request.instrument.symbol.trim().toUpperCase();
    const technical = request.technicalIntelligence;
    if (technical) {
      const change = technical.priceTrend.returns.percentageChange;
      result.push({
        id: 'technical:price-return',
        sourceStage: 'TECHNICAL_INTELLIGENCE',
        timestamp: technical.analyzedAt,
        subject,
        polarity:
          change > 0 ? 'SUPPORTING' : change < 0 ? 'CONFLICTING' : 'NEUTRAL',
        relevance: 'DIRECT',
        summary: `Technical return is ${change}% over the ${technical.interval} analysis timeframe.`,
        provenance: {
          sourceId: technical.version,
          source: 'Technical Intelligence',
        },
        freshness: 'CURRENT',
      });
    }
    const news = request.newsIntelligence;
    if (news && news.availability !== 'UNAVAILABLE')
      for (const article of news.articles.filter(
        (item) => item.relevance !== 'NONE',
      )) {
        const polarity =
          article.sentiment === 'POSITIVE'
            ? 'SUPPORTING'
            : article.sentiment === 'NEGATIVE'
              ? 'CONFLICTING'
              : 'NEUTRAL';
        result.push({
          id: `news:${article.articleId}`,
          sourceStage: 'NEWS_INTELLIGENCE',
          timestamp: article.publishedAt,
          subject,
          polarity,
          relevance:
            article.relevance === 'DIRECT'
              ? 'DIRECT'
              : article.relevance === 'SECTOR'
                ? 'SECTOR'
                : 'MARKET',
          summary: `${article.sentiment} news: ${article.title}`,
          provenance: {
            sourceId: article.url ?? `${article.source}:${article.title}`,
            source: article.source,
          },
          freshness: 'CURRENT',
        });
      }
    const macro = request.macroIntelligence;
    if (macro && macro.availability !== 'UNAVAILABLE')
      for (const item of macro.evidence) {
        result.push({
          id: `macro:${item.indicatorId}`,
          sourceStage: 'MACRO_INTELLIGENCE',
          timestamp: item.observationDate,
          subject,
          polarity: 'NEUTRAL',
          relevance: 'MARKET',
          summary: item.assessment,
          provenance: { sourceId: item.indicatorId, source: item.source },
          freshness: item.freshness === 'STALE' ? 'STALE' : 'CURRENT',
        });
      }
    const intermarket = request.intermarketIntelligence;
    if (intermarket && intermarket.availability !== 'UNAVAILABLE')
      for (const signal of intermarket.signals.filter(
        (item) => item.state !== 'INSUFFICIENT_DATA',
      )) {
        result.push({
          id: `intermarket:${signal.relatedSymbol}`,
          sourceStage: 'INTERMARKET_INTELLIGENCE',
          timestamp: intermarket.analyzedAt,
          subject,
          polarity:
            signal.state === 'CONFIRMING'
              ? 'SUPPORTING'
              : signal.state === 'CONFLICTING'
                ? 'CONFLICTING'
                : 'NEUTRAL',
          relevance: 'MARKET',
          summary: `${signal.relatedSymbol}: ${signal.reason}`,
          provenance: {
            sourceId: signal.relatedSymbol,
            source: 'Intermarket Intelligence',
          },
          freshness: intermarket.warnings.some((item) => item.includes('stale'))
            ? 'STALE'
            : 'CURRENT',
        });
      }
    const sector = request.sectorIntelligence;
    if (
      sector &&
      sector.availability !== 'UNAVAILABLE' &&
      sector.breadth.length > 0
    ) {
      const average =
        sector.breadth.reduce(
          (sum, item) => sum + (item.participationPercent ?? 0),
          0,
        ) / sector.breadth.length;
      const participation =
        average >= 60
          ? 'broad participation'
          : average <= 40
            ? 'narrow participation'
            : 'mixed participation';
      result.push({
        id: 'sector:breadth',
        sourceStage: 'SECTOR_INTELLIGENCE',
        timestamp: sector.analyzedAt,
        subject,
        polarity:
          average >= 50
            ? 'SUPPORTING'
            : average < 40
              ? 'CONFLICTING'
              : 'NEUTRAL',
        relevance: 'SECTOR',
        summary: `Sector breadth shows ${participation} at ${Number(average.toFixed(2))}%.`,
        provenance: { sourceId: sector.version, source: 'Sector Intelligence' },
        freshness: 'CURRENT',
      });
    }
    return result;
  }

  private unavailable(
    request: KnowledgeContextRequest,
    limitation: string,
  ): KnowledgeContextResult {
    const snapshot = this.contextBuilder.build({
      ...request,
      analysisAt: new Date().toISOString(),
    });
    const retrieval = {
      status: 'NOT_CONFIGURED' as const,
      items: [],
      note: null,
    };
    return {
      version: 'KCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability: 'UNAVAILABLE',
      snapshot,
      situation: this.classifier.classify(
        [],
        snapshot.missingStages,
        retrieval.status,
      ),
      evidence: [],
      relationships: [],
      retrieval,
      warnings: [limitation],
      limitations: [limitation],
    };
  }
}
