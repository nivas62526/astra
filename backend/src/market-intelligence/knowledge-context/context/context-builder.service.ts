import { Injectable } from '@nestjs/common';
import {
  ContextSourceStage,
  KnowledgeContextRequest,
  KnowledgeContextSnapshot,
} from '../knowledge-context.types';

const STAGES: readonly ContextSourceStage[] = [
  'TECHNICAL_INTELLIGENCE',
  'FUNDAMENTAL_INTELLIGENCE',
  'NEWS_INTELLIGENCE',
  'MACRO_INTELLIGENCE',
  'INTERMARKET_INTELLIGENCE',
  'SECTOR_INTELLIGENCE',
];

@Injectable()
export class ContextBuilderService {
  build(request: KnowledgeContextRequest): KnowledgeContextSnapshot {
    const stageResults = {
      TECHNICAL_INTELLIGENCE: request.technicalIntelligence,
      FUNDAMENTAL_INTELLIGENCE: request.fundamentalIntelligence,
      NEWS_INTELLIGENCE: request.newsIntelligence,
      MACRO_INTELLIGENCE: request.macroIntelligence,
      INTERMARKET_INTELLIGENCE: request.intermarketIntelligence,
      SECTOR_INTELLIGENCE: request.sectorIntelligence,
    } as const;
    const missingStages = STAGES.filter((stage) => {
      const result = stageResults[stage] as
        { readonly availability?: string } | null | undefined;
      return (
        !result ||
        ('availability' in result && result.availability === 'UNAVAILABLE')
      );
    });
    const staleStages: ContextSourceStage[] = [];
    if (
      request.macroIntelligence?.evidence.some(
        (item) => item.freshness === 'STALE',
      )
    )
      staleStages.push('MACRO_INTELLIGENCE');
    if (
      request.intermarketIntelligence?.warnings.some((item) =>
        item.includes('stale'),
      )
    )
      staleStages.push('INTERMARKET_INTELLIGENCE');
    return {
      instrument: request.instrument,
      analysisAt: request.analysisAt,
      technicalTimeframe: request.technicalIntelligence?.interval ?? null,
      missingStages,
      staleStages,
    };
  }
}
