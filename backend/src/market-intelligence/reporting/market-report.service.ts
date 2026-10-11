import { Injectable } from '@nestjs/common';
import { MarketReport, MarketReportRequest } from './market-report.types';

@Injectable()
export class MarketReportService {
  private readonly versionByInstrument = new Map<string, number>();
  private readonly reports = new Map<string, MarketReport>();

  assemble(request: MarketReportRequest): MarketReport {
    const instrumentId = `${request.instrument.exchange}:${request.instrument.symbol}`;
    const existing = this.reports.get(`${request.requestId}:${request.asOf}`);
    if (existing) return existing;
    const missing = [
      ...(!request.evidenceFusion ? ['EVIDENCE_FUSION'] : []),
      ...(!request.riskIntelligence ? ['RISK_INTELLIGENCE'] : []),
      ...(!request.scenarioIntelligence ? ['SCENARIO_INTELLIGENCE'] : []),
      ...(!request.confidenceCalibration ? ['CONFIDENCE_CALIBRATION'] : []),
      ...(!request.explanation ? ['EXPLANATION'] : []),
    ];
    const inconsistent =
      [
        request.riskIntelligence?.requestId,
        request.scenarioIntelligence?.requestId,
        request.confidenceCalibration?.requestId,
        request.explanation?.requestId,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value !== request.requestId) ||
      [
        request.riskIntelligence?.asOf,
        request.scenarioIntelligence?.asOf,
        request.confidenceCalibration?.asOf,
        request.explanation?.asOf,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value !== request.asOf);
    const blocked =
      inconsistent || request.riskIntelligence?.status === 'BLOCKED';
    const reportVersion = (this.versionByInstrument.get(instrumentId) ?? 0) + 1;
    const result: MarketReport = Object.freeze({
      version: 'MRDE-1.0',
      reportId: `${request.requestId}:report:${reportVersion}`,
      requestId: request.requestId,
      instrumentId,
      reportVersion,
      asOf: request.asOf,
      status: blocked
        ? 'BLOCKED'
        : missing.length ||
            request.confidenceCalibration?.status !== 'AVAILABLE' ||
            request.explanation?.status === 'DEGRADED'
          ? 'DEGRADED'
          : 'COMPLETE',
      completeness: Object.freeze({
        includedStages: Object.freeze(
          [
            'EVIDENCE_FUSION',
            'RISK_INTELLIGENCE',
            'SCENARIO_INTELLIGENCE',
            'CONFIDENCE_CALIBRATION',
            'EXPLANATION',
          ].filter((stage) => !missing.includes(stage)),
        ),
        missingStages: Object.freeze(missing),
        failedStages: Object.freeze(
          inconsistent ? ['CONSISTENCY_VALIDATION'] : [],
        ),
      }),
      hardRiskFlags: Object.freeze(
        request.riskIntelligence?.hardRiskFlags ?? [],
      ),
      unresolvedConflicts: Object.freeze(
        request.evidenceFusion?.unresolvedConflicts ?? [],
      ),
      dataLimitations: Object.freeze([
        ...(request.evidenceFusion?.limitations ?? []),
        ...(request.confidenceCalibration?.limitations ?? []),
        ...(request.explanation?.limitations ?? []),
      ]),
      sourceResultVersions: Object.freeze(this.sources(request)),
      methodologyVersions: Object.freeze({
        evidenceFusion: request.evidenceFusion?.version ?? 'unavailable',
        risk: request.riskIntelligence?.version ?? 'unavailable',
        scenario: request.scenarioIntelligence?.version ?? 'unavailable',
        confidence: request.confidenceCalibration?.version ?? 'unavailable',
        explanation: request.explanation?.version ?? 'unavailable',
      }),
      explanation: request.explanation,
      delivery: Object.freeze({ status: 'ASSEMBLED', duplicate: false }),
    });
    this.versionByInstrument.set(instrumentId, reportVersion);
    this.reports.set(`${request.requestId}:${request.asOf}`, result);
    return result;
  }

  private sources(
    request: MarketReportRequest,
  ): MarketReport['sourceResultVersions'] {
    const items = [
      request.evidenceFusion && {
        stage: 'EVIDENCE_FUSION',
        resultId: request.evidenceFusion.provenance.requestId,
        version: request.evidenceFusion.version,
        asOf: request.evidenceFusion.provenance.asOf,
      },
      request.riskIntelligence && {
        stage: 'RISK_INTELLIGENCE',
        resultId: request.riskIntelligence.assessmentId,
        version: request.riskIntelligence.version,
        asOf: request.riskIntelligence.asOf,
      },
      request.scenarioIntelligence && {
        stage: 'SCENARIO_INTELLIGENCE',
        resultId: request.scenarioIntelligence.scenarioSetId,
        version: request.scenarioIntelligence.version,
        asOf: request.scenarioIntelligence.asOf,
      },
      request.confidenceCalibration && {
        stage: 'CONFIDENCE_CALIBRATION',
        resultId: request.confidenceCalibration.assessmentId,
        version: request.confidenceCalibration.version,
        asOf: request.confidenceCalibration.asOf,
      },
      request.explanation && {
        stage: 'EXPLANATION',
        resultId: request.explanation.explanationId,
        version: request.explanation.version,
        asOf: request.explanation.asOf,
      },
    ].filter((item): item is NonNullable<typeof item> => Boolean(item));
    return Object.freeze(items);
  }
}
