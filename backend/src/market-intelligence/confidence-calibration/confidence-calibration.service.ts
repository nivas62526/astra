import { Injectable } from '@nestjs/common';

import {
  ClaimConfidence,
  ConfidenceCalibrationRequest,
  ConfidenceCalibrationResult,
  ConfidenceClaim,
  ConfidenceClaimType,
} from './confidence-calibration.types';

@Injectable()
export class ConfidenceCalibrationService {
  assess(request: ConfidenceCalibrationRequest): ConfidenceCalibrationResult {
    const evidence = request.evidenceFusion;
    const risk = request.riskIntelligence;
    const scenario = request.scenarioIntelligence;
    const claims = [
      this.claim(
        'DATA_FRESHNESS',
        request,
        request.knowledgeContext
          ? this.level(
              request.knowledgeContext.availability === 'AVAILABLE',
              request.knowledgeContext.availability === 'PARTIAL',
            )
          : 'INSUFFICIENT',
        request.knowledgeContext?.warnings ?? [],
      ),
      this.claim(
        'MARKET_REGIME',
        request,
        request.regime
          ? this.level(
              request.regime.confidence >= 0.7,
              request.regime.confidence >= 0.4,
            )
          : 'INSUFFICIENT',
        [],
      ),
      this.claim(
        'EVIDENCE_INTERPRETATION',
        request,
        evidence
          ? this.level(
              evidence.status === 'SUCCESS' &&
                evidence.assessment !== 'CONFLICTED',
              evidence.status !== 'FAILED',
            )
          : 'INSUFFICIENT',
        evidence?.unresolvedConflicts ?? [],
      ),
      this.claim(
        'RISK_STATE',
        request,
        risk
          ? this.level(
              risk.completeness === 'FULL' && risk.unknownFactors.length === 0,
              risk.status !== 'INSUFFICIENT_DATA',
            )
          : 'INSUFFICIENT',
        risk?.unknownFactors ?? [],
      ),
      this.claim(
        'SCENARIO_SET',
        request,
        scenario
          ? this.level(
              scenario.availability === 'AVAILABLE',
              scenario.availability === 'PARTIAL',
            )
          : 'INSUFFICIENT',
        scenario?.limitations ?? [],
      ),
    ];
    const unavailable = claims.every(
      (claim) => claim.confidence === 'INSUFFICIENT',
    );
    const partial = claims.some(
      (claim) =>
        claim.confidence === 'INSUFFICIENT' || claim.confidence === 'LOW',
    );
    return Object.freeze({
      version: 'CCE-1.0',
      assessmentId: `${request.requestId}:confidence`,
      requestId: request.requestId,
      instrumentId: request.instrumentId,
      asOf: request.asOf,
      status: unavailable ? 'UNAVAILABLE' : partial ? 'PARTIAL' : 'AVAILABLE',
      calibrationStatus: 'NOT_CALIBRATED',
      claims: Object.freeze(claims),
      warnings: Object.freeze([
        'No outcome-linked, held-out calibration dataset is configured; probabilities are withheld.',
      ]),
      limitations: Object.freeze([
        'Claim confidence describes support and data conditions, not outcome probability.',
        'Calibration requires point-in-time forecasts linked to later defined outcomes.',
      ]),
      methodologyVersion: 'CCE-1.0',
    });
  }

  private claim(
    type: ConfidenceClaimType,
    request: ConfidenceCalibrationRequest,
    confidence: ClaimConfidence,
    limitations: readonly string[],
  ): ConfidenceClaim {
    return Object.freeze({
      claimId: `${request.requestId}:${type.toLowerCase()}`,
      type,
      confidence,
      calibrationStatus: 'NOT_CALIBRATED',
      supportingReferences: Object.freeze(this.references(type, request)),
      contradictoryReferences: Object.freeze(
        type === 'EVIDENCE_INTERPRETATION'
          ? (request.evidenceFusion?.unresolvedConflicts ?? [])
          : [],
      ),
      limitations: Object.freeze([...limitations]),
      probability: null,
    });
  }

  private references(
    type: ConfidenceClaimType,
    request: ConfidenceCalibrationRequest,
  ): readonly string[] {
    if (type === 'MARKET_REGIME')
      return request.regime ? ['market-regime'] : [];
    if (type === 'DATA_FRESHNESS')
      return (
        request.knowledgeContext?.evidence.map(
          (item) => item.provenance.sourceId,
        ) ?? []
      );
    if (type === 'EVIDENCE_INTERPRETATION')
      return request.evidenceFusion?.provenance.sourceReferences ?? [];
    if (type === 'RISK_STATE')
      return request.riskIntelligence?.provenance ?? [];
    return (
      request.scenarioIntelligence?.scenarios.map((item) => item.scenarioId) ??
      []
    );
  }

  private level(high: boolean, moderate: boolean): ClaimConfidence {
    return high ? 'HIGH' : moderate ? 'MODERATE' : 'LOW';
  }
}
