import {
  DecisionDirection,
  EvidenceSignal,
} from './decision-model.types';
import {
  FusedEvidenceContribution,
  SignalFusionResult,
} from './signal-fusion.types';

export class SignalFusionService {
  fuse(
    evidence: readonly EvidenceSignal[],
  ): SignalFusionResult {
    const contributions: FusedEvidenceContribution[] = [];

    let bullishScore = 0;
    let bearishScore = 0;
    let neutralScore = 0;
    let totalEvidenceWeight = 0;

    for (const signal of evidence) {
      const effectiveWeight =
        signal.strength *
        signal.confidence *
        signal.reliability *
        signal.dataQuality;

      totalEvidenceWeight += effectiveWeight;

      let signedContribution = 0;

      switch (signal.direction) {
        case 'BULLISH':
          bullishScore += effectiveWeight;
          signedContribution = effectiveWeight;
          break;

        case 'BEARISH':
          bearishScore += effectiveWeight;
          signedContribution = -effectiveWeight;
          break;

        case 'NEUTRAL':
          neutralScore += effectiveWeight;
          break;

        case 'UNKNOWN':
          break;
      }

      contributions.push(
        Object.freeze({
          evidenceId: signal.id,
          direction: signal.direction,
          effectiveWeight,
          signedContribution,
        }),
      );
    }

    const netScore = bullishScore - bearishScore;

    const directionalStrength =
      totalEvidenceWeight === 0
        ? 0
        : Math.abs(netScore) / totalEvidenceWeight;

    const direction = this.resolveDirection(
      bullishScore,
      bearishScore,
      neutralScore,
      totalEvidenceWeight,
    );

    return Object.freeze({
      direction,
      bullishScore,
      bearishScore,
      neutralScore,
      totalEvidenceWeight,
      netScore,
      directionalStrength,
      contributions: Object.freeze(contributions),
      evidenceCount: evidence.length,
    });
  }

  private resolveDirection(
    bullishScore: number,
    bearishScore: number,
    neutralScore: number,
    totalEvidenceWeight: number,
  ): DecisionDirection {
    if (totalEvidenceWeight === 0) {
      return 'UNKNOWN';
    }

    if (
      bullishScore === 0 &&
      bearishScore === 0 &&
      neutralScore > 0
    ) {
      return 'NEUTRAL';
    }

    if (bullishScore === 0 && bearishScore === 0) {
      return 'UNKNOWN';
    }

    if (bullishScore === bearishScore) {
      return 'NEUTRAL';
    }

    if (bullishScore > bearishScore) {
      return 'BULLISH';
    }

    return 'BEARISH';
  }
}

