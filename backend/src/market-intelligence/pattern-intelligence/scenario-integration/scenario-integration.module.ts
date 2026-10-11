/**
 * ASTRA 006J -- Scenario Integration Module
 */

import { Module } from '@nestjs/common';

import { ScenarioIntegrationSchemaService } from './scenario-integration.schema';
import { IntegrationCompatibilityService }  from './compatibility/integration-compatibility.service';
import { IntegrationSafetyService }         from './safety/integration-safety.service';
import { HistoricalEvidenceAdapter }        from './adapters/historical-evidence.adapter';
import { HistoricalMatchAdapter }           from './adapters/historical-match.adapter';
import { EvidenceIntegrationService }       from './integration/evidence-integration.service';
import { ScenarioIntegrationService }       from './scenario-integration.service';
import { DecisionPipeline }                 from '../decision/decision-pipeline';

@Module({
  providers: [
    ScenarioIntegrationSchemaService,
    IntegrationCompatibilityService,
    IntegrationSafetyService,
    HistoricalEvidenceAdapter,
    HistoricalMatchAdapter,
    EvidenceIntegrationService,
    DecisionPipeline,
    ScenarioIntegrationService,
  ],
  exports: [ScenarioIntegrationService],
})
export class ScenarioIntegrationModule {}
