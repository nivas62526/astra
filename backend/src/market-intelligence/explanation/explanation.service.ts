import { Injectable } from '@nestjs/common';
import {
  ExplanationClaim,
  ExplanationRequest,
  ExplanationResult,
} from './explanation.types';

@Injectable()
export class ExplanationService {
  explain(request: ExplanationRequest): ExplanationResult {
    const claims: ExplanationClaim[] = [];
    if (request.regime)
      claims.push(
        this.claim(
          request,
          'OBSERVED_FACT',
          `Observed market regime: ${request.regime.regime}.`,
          ['market-regime'],
          [],
        ),
      );
    if (request.evidenceFusion)
      claims.push(
        this.claim(
          request,
          'INTERPRETATION',
          `Evidence fusion assessment: ${request.evidenceFusion.assessment}.`,
          request.evidenceFusion.provenance.sourceReferences,
          request.evidenceFusion.unresolvedConflicts,
        ),
      );
    if (request.riskIntelligence)
      claims.push(
        this.claim(
          request,
          'RISK_WARNING',
          `Current risk state: ${request.riskIntelligence.status} (${request.riskIntelligence.overallLevel}).`,
          request.riskIntelligence.provenance,
          [
            ...request.riskIntelligence.hardRiskFlags,
            ...request.riskIntelligence.unknownFactors,
          ],
        ),
      );
    for (const scenario of request.scenarioIntelligence?.scenarios ?? []) {
      claims.push(
        this.claim(
          request,
          'SCENARIO',
          `${scenario.family} scenario is ${scenario.status}; it remains conditional on its declared triggers and invalidation conditions.`,
          scenario.supportingEvidence.map((item) => item.sourceReference),
          scenario.limitations,
        ),
      );
    }
    const verified = claims.filter(
      (claim) => claim.sourceReferences.length > 0,
    );
    const safeClaims = claims.filter(
      (claim) => claim.sourceReferences.length > 0,
    );
    const warnings = [
      ...(request.confidenceCalibration?.calibrationStatus === 'NOT_CALIBRATED'
        ? [
            'Scenario probabilities are not available because calibration is not configured.',
          ]
        : []),
      ...(claims.length === safeClaims.length
        ? []
        : ['Claims without source references were rejected.']),
    ];
    return Object.freeze({
      version: 'AERE-1.0',
      explanationId: `${request.requestId}:explanation`,
      requestId: request.requestId,
      instrumentId: request.instrumentId,
      asOf: request.asOf,
      status:
        verified.length === claims.length && claims.length > 0
          ? 'COMPLETE'
          : 'DEGRADED',
      mode: 'DETERMINISTIC_FALLBACK',
      claims: Object.freeze(safeClaims),
      summary: safeClaims.length
        ? safeClaims.map((claim) => claim.text).join(' ')
        : 'No traceable explanation can be generated from the available inputs.',
      warnings: Object.freeze(warnings),
      limitations: Object.freeze([
        'No LLM is invoked by the deterministic fallback. Untrusted market text is never interpreted as instructions.',
      ]),
      methodologyVersion: 'AERE-1.0',
    });
  }

  private claim(
    request: ExplanationRequest,
    type: ExplanationClaim['type'],
    text: string,
    sourceReferences: readonly string[],
    limitations: readonly string[],
  ): ExplanationClaim {
    return Object.freeze({
      claimId: `${request.requestId}:${type.toLowerCase()}:${sourceReferences.length}`,
      type,
      text,
      sourceReferences: Object.freeze([...sourceReferences]),
      asOf: request.asOf,
      limitations: Object.freeze([...limitations]),
      verificationStatus: sourceReferences.length
        ? type === 'INTERPRETATION' || type === 'SCENARIO'
          ? 'SUPPORTED_INTERPRETATION'
          : 'VERIFIED'
        : 'REJECTED',
    });
  }
}
