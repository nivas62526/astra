import { Injectable } from '@nestjs/common';
import {
  ContextEvidence,
  ContextSourceStage,
  DataCoverage,
  EvidenceAlignment,
  KnowledgeRetrievalStatus,
  SituationClassification,
  SituationDirection,
  SituationParticipation,
} from '../knowledge-context.types';

@Injectable()
export class SituationClassifierService {
  classify(
    evidence: readonly ContextEvidence[],
    missingStages: readonly ContextSourceStage[],
    retrievalStatus: KnowledgeRetrievalStatus,
  ): SituationClassification {
    const technical = evidence.find(
      (item) => item.sourceStage === 'TECHNICAL_INTELLIGENCE',
    );
    const direction: SituationDirection =
      technical?.polarity === 'SUPPORTING'
        ? 'BULLISH'
        : technical?.polarity === 'CONFLICTING'
          ? 'BEARISH'
          : 'UNKNOWN';
    const sector = evidence.find(
      (item) => item.sourceStage === 'SECTOR_INTELLIGENCE',
    );
    const participation: SituationParticipation = sector?.summary.includes(
      'broad participation',
    )
      ? 'BROAD'
      : sector?.summary.includes('narrow participation')
        ? 'NARROW'
        : sector
          ? 'MIXED'
          : 'UNKNOWN';
    const supporting = evidence.filter(
      (item) => item.polarity === 'SUPPORTING',
    ).length;
    const conflicting = evidence.filter(
      (item) => item.polarity === 'CONFLICTING',
    ).length;
    const evidenceAlignment: EvidenceAlignment =
      evidence.length === 0
        ? 'INSUFFICIENT'
        : supporting > 0 && conflicting > 0
          ? 'CONFLICTING'
          : conflicting > 1
            ? 'MIXED'
            : supporting > 0
              ? 'ALIGNED'
              : 'INSUFFICIENT';
    const dataCoverage: DataCoverage =
      missingStages.length === 0
        ? 'COMPLETE'
        : evidence.length === 0
          ? 'INSUFFICIENT'
          : 'PARTIAL';
    return {
      direction,
      participation,
      evidenceAlignment,
      dataCoverage,
      knowledgeRetrieval: retrievalStatus,
    };
  }
}
