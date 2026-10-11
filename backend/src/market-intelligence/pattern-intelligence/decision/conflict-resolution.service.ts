import {
  DecisionContradiction,
  EvidenceSignal,
} from './decision-model.types';

export class ConflictResolutionService {
  resolve(
    evidence: readonly EvidenceSignal[],
  ): readonly DecisionContradiction[] {
    const bullish = evidence.filter(
      (signal) => signal.direction === 'BULLISH',
    );

    const bearish = evidence.filter(
      (signal) => signal.direction === 'BEARISH',
    );

    if (bullish.length === 0 || bearish.length === 0) {
      return Object.freeze([]);
    }

    const bullishStrength =
      this.aggregateStrength(bullish);

    const bearishStrength =
      this.aggregateStrength(bearish);

    const totalDirectionalStrength =
      bullishStrength + bearishStrength;

    if (totalDirectionalStrength === 0) {
      return Object.freeze([]);
    }

    const stronger =
      Math.max(
        bullishStrength,
        bearishStrength,
      );

    const weaker =
      Math.min(
        bullishStrength,
        bearishStrength,
      );

    const severity =
      stronger === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              weaker / stronger,
            ),
          );

    const contradiction: DecisionContradiction = {
      id: `contradiction-${this.buildStableId(
        bullish,
        bearish,
      )}`,

      bullishEvidenceIds: Object.freeze(
        bullish.map((signal) => signal.id),
      ),

      bearishEvidenceIds: Object.freeze(
        bearish.map((signal) => signal.id),
      ),

      severity,

      explanation:
        this.buildExplanation(
          bullish,
          bearish,
          severity,
        ),
    };

    return Object.freeze([
      Object.freeze(contradiction),
    ]);
  }

  private aggregateStrength(
    signals: readonly EvidenceSignal[],
  ): number {
    return signals.reduce(
      (total, signal) =>
        total +
        signal.strength *
          signal.confidence *
          signal.reliability *
          signal.dataQuality,
      0,
    );
  }

  private buildExplanation(
    bullish: readonly EvidenceSignal[],
    bearish: readonly EvidenceSignal[],
    severity: number,
  ): string {
    const level =
      severity >= 0.8
        ? 'extreme'
        : severity >= 0.6
          ? 'strong'
          : severity >= 0.3
            ? 'moderate'
            : 'weak';

    return (
      `${level} contradiction between ` +
      `${bullish.length} bullish evidence signal(s) and ` +
      `${bearish.length} bearish evidence signal(s).`
    );
  }

  private buildStableId(
    bullish: readonly EvidenceSignal[],
    bearish: readonly EvidenceSignal[],
  ): string {
    return [
      ...bullish.map((signal) => signal.id),
      ...bearish.map((signal) => signal.id),
    ]
      .sort()
      .join('-');
  }
}
