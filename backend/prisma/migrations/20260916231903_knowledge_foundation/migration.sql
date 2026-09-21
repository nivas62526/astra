-- CreateEnum
CREATE TYPE "KnowledgeSourceType" AS ENUM ('FILE', 'WEB', 'RESEARCH', 'MARKET', 'USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "KnowledgeDocumentStatus" AS ENUM ('CREATED', 'PROCESSING', 'READY', 'FAILED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "KnowledgeChunkStatus" AS ENUM ('CREATED', 'EMBEDDED', 'INDEXED', 'FAILED');

-- CreateTable
CREATE TABLE "knowledge_source" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'KNOWLEDGE_SOURCE',
    "name" VARCHAR(250) NOT NULL,
    "type" "KnowledgeSourceType" NOT NULL,
    "uri" TEXT,
    "description" TEXT,
    "metadata" JSONB,
    "status" "EntityStatus" NOT NULL DEFAULT 'CREATED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "confidence" DECIMAL(5,4),
    "dataQuality" DECIMAL(5,4),
    "deletedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "knowledge_source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_document" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'KNOWLEDGE_DOCUMENT',
    "sourceId" UUID NOT NULL,
    "title" VARCHAR(500) NOT NULL,
    "fileName" VARCHAR(500),
    "mimeType" VARCHAR(150),
    "fileSize" BIGINT,
    "checksum" VARCHAR(128),
    "status" "KnowledgeDocumentStatus" NOT NULL DEFAULT 'CREATED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "language" VARCHAR(20),
    "description" TEXT,
    "metadata" JSONB,
    "confidence" DECIMAL(5,4),
    "dataQuality" DECIMAL(5,4),
    "deletedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "knowledge_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_chunk" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'KNOWLEDGE_CHUNK',
    "documentId" UUID NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "pageNumber" INTEGER,
    "section" TEXT,
    "tokenCount" INTEGER,
    "characterCount" INTEGER,
    "status" "KnowledgeChunkStatus" NOT NULL DEFAULT 'CREATED',
    "embeddingProvider" VARCHAR(100),
    "embeddingModel" VARCHAR(150),
    "vectorId" VARCHAR(200),
    "metadata" JSONB,
    "confidence" DECIMAL(5,4),
    "dataQuality" DECIMAL(5,4),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "knowledge_chunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_source_ueid_key" ON "knowledge_source"("ueid");

-- CreateIndex
CREATE INDEX "knowledge_source_type_idx" ON "knowledge_source"("type");

-- CreateIndex
CREATE INDEX "knowledge_source_status_idx" ON "knowledge_source"("status");

-- CreateIndex
CREATE INDEX "knowledge_source_createdAt_idx" ON "knowledge_source"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_document_ueid_key" ON "knowledge_document"("ueid");

-- CreateIndex
CREATE INDEX "knowledge_document_sourceId_idx" ON "knowledge_document"("sourceId");

-- CreateIndex
CREATE INDEX "knowledge_document_status_idx" ON "knowledge_document"("status");

-- CreateIndex
CREATE INDEX "knowledge_document_createdAt_idx" ON "knowledge_document"("createdAt");

-- CreateIndex
CREATE INDEX "knowledge_document_checksum_idx" ON "knowledge_document"("checksum");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_chunk_ueid_key" ON "knowledge_chunk"("ueid");

-- CreateIndex
CREATE INDEX "knowledge_chunk_documentId_idx" ON "knowledge_chunk"("documentId");

-- CreateIndex
CREATE INDEX "knowledge_chunk_status_idx" ON "knowledge_chunk"("status");

-- CreateIndex
CREATE INDEX "knowledge_chunk_vectorId_idx" ON "knowledge_chunk"("vectorId");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_chunk_documentId_chunkIndex_key" ON "knowledge_chunk"("documentId", "chunkIndex");

-- AddForeignKey
ALTER TABLE "knowledge_document" ADD CONSTRAINT "knowledge_document_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "knowledge_source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunk" ADD CONSTRAINT "knowledge_chunk_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "knowledge_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
