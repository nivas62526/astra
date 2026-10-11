import { Injectable } from '@nestjs/common';
import {
  ContextEvidence,
  EvidenceRelationship,
} from '../knowledge-context.types';

@Injectable()
export class EvidenceLinkerService {
  link(evidence: readonly ContextEvidence[]): EvidenceRelationship[] {
    const relationships: EvidenceRelationship[] = [];
    for (let leftIndex = 0; leftIndex < evidence.length; leftIndex += 1) {
      for (
        let rightIndex = leftIndex + 1;
        rightIndex < evidence.length;
        rightIndex += 1
      ) {
        const left = evidence[leftIndex];
        const right = evidence[rightIndex];
        if (left.provenance.sourceId === right.provenance.sourceId) {
          relationships.push({
            type: 'DUPLICATES',
            fromEvidenceId: left.id,
            toEvidenceId: right.id,
            reason:
              'Evidence shares the same source origin and is not independent corroboration.',
          });
        } else if (
          left.subject === right.subject &&
          left.polarity !== 'NEUTRAL' &&
          right.polarity !== 'NEUTRAL'
        ) {
          relationships.push({
            type: left.polarity === right.polarity ? 'SUPPORTS' : 'CONTRADICTS',
            fromEvidenceId: left.id,
            toEvidenceId: right.id,
            reason:
              left.polarity === right.polarity
                ? 'Independent sources point in the same direction.'
                : 'Sources point in different directions and must both be retained.',
          });
        } else if (left.subject === right.subject) {
          relationships.push({
            type: 'RELATED_TO',
            fromEvidenceId: left.id,
            toEvidenceId: right.id,
            reason: 'Evidence concerns the same market subject.',
          });
        }
      }
    }
    return relationships;
  }
}
