-- CreateTable
CREATE TABLE "HistoricalPatternMemory" (
    "id" UUID NOT NULL,
    "observationId" TEXT NOT NULL,
    "observationKey" TEXT NOT NULL,
    "identityHash" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "exchange" TEXT NOT NULL,
    "assetType" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "timeframe" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "currentPrice" DOUBLE PRECISION,
    "contractVersion" TEXT NOT NULL,
    "snapshotVersion" TEXT NOT NULL,
    "vectorVersion" TEXT NOT NULL,
    "featureVocabularyVersion" TEXT NOT NULL,
    "memoryContractVersion" TEXT NOT NULL,
    "memorySchemaVersion" TEXT NOT NULL,
    "memoryVectorVersion" TEXT NOT NULL,
    "semanticFingerprintKey" TEXT NOT NULL,
    "qualityScore" DOUBLE PRECISION NOT NULL,
    "qualityValid" BOOLEAN NOT NULL,
    "qualityIssueCount" INTEGER NOT NULL,
    "featureCoverage" DOUBLE PRECISION NOT NULL,
    "missingFeatureCount" INTEGER NOT NULL,
    "invalidFeatureCount" INTEGER NOT NULL,
    "staleData" BOOLEAN NOT NULL,
    "timeframeCoverage" DOUBLE PRECISION NOT NULL,
    "featureNames" TEXT[],
    "featureValues" DOUBLE PRECISION[],
    "featureAvailability" TEXT[],
    "observation" JSONB NOT NULL,
    "qdrantCollectionName" TEXT,
    "qdrantPointId" TEXT,
    "vectorIndexStatus" TEXT NOT NULL,
    "vectorIndexedAt" TIMESTAMP(3),
    "vectorIndexError" TEXT,
    "storedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoricalPatternMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HistoricalPatternMemory_observationId_key" ON "HistoricalPatternMemory"("observationId");

-- CreateIndex
CREATE UNIQUE INDEX "HistoricalPatternMemory_observationKey_key" ON "HistoricalPatternMemory"("observationKey");

-- CreateIndex
CREATE UNIQUE INDEX "HistoricalPatternMemory_identityHash_key" ON "HistoricalPatternMemory"("identityHash");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_symbol_observedAt_idx" ON "HistoricalPatternMemory"("symbol", "observedAt");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_exchange_symbol_timeframe_observedA_idx" ON "HistoricalPatternMemory"("exchange", "symbol", "timeframe", "observedAt");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_assetType_timeframe_observedAt_idx" ON "HistoricalPatternMemory"("assetType", "timeframe", "observedAt");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_source_observedAt_idx" ON "HistoricalPatternMemory"("source", "observedAt");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_semanticFingerprintKey_idx" ON "HistoricalPatternMemory"("semanticFingerprintKey");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_qualityValid_observedAt_idx" ON "HistoricalPatternMemory"("qualityValid", "observedAt");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_vectorIndexStatus_idx" ON "HistoricalPatternMemory"("vectorIndexStatus");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_contractVersion_snapshotVersion_vec_idx" ON "HistoricalPatternMemory"("contractVersion", "snapshotVersion", "vectorVersion");

-- CreateIndex
CREATE INDEX "HistoricalPatternMemory_featureVocabularyVersion_idx" ON "HistoricalPatternMemory"("featureVocabularyVersion");
