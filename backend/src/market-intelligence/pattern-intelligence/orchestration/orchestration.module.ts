/**
 * ASTRA 006K â€” Orchestration NestJS Module
 */

import { Module } from '@nestjs/common';

import { OrchestrationSchemaService } from './orchestration.schema';
import { OrchestrationService }       from './orchestration.service';

import { FeatureExtractionEngine }    from '../inference/engines/feature-extraction.engine';
import { InferenceOrchestrator }      from '../inference/engines/inference-orchestrator';

import { HistoricalPatternSimilarityModule } from '../similarity/historical-pattern-similarity.module';

import { ScenarioIntegrationSchemaService } from '../scenario-integration/scenario-integration.schema';
import { IntegrationCompatibilityService }  from '../scenario-integration/compatibility/integration-compatibility.service';
import { IntegrationSafetyService }         from '../scenario-integration/safety/integration-safety.service';
import { HistoricalEvidenceAdapter }        from '../scenario-integration/adapters/historical-evidence.adapter';
import { HistoricalMatchAdapter }           from '../scenario-integration/adapters/historical-match.adapter';
import { EvidenceIntegrationService }       from '../scenario-integration/integration/evidence-integration.service';
import { ScenarioIntegrationService }       from '../scenario-integration/scenario-integration.service';
import { DecisionPipeline }                 from '../decision/decision-pipeline';

@Module({
  imports: [HistoricalPatternSimilarityModule],
  providers: [
    // 006K
    OrchestrationSchemaService,
    OrchestrationService,

    // 006H
    FeatureExtractionEngine,
    InferenceOrchestrator,

    // 006J
    ScenarioIntegrationSchemaService,
    IntegrationCompatibilityService,
    IntegrationSafetyService,
    HistoricalEvidenceAdapter,
    HistoricalMatchAdapter,
    EvidenceIntegrationService,
    DecisionPipeline,
    ScenarioIntegrationService,
  ],
  exports: [OrchestrationService],
})
export class OrchestrationModule {}

