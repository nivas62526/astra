-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'AUDIT_LOG',
    "action" VARCHAR(100) NOT NULL,
    "actor" VARCHAR(50) NOT NULL DEFAULT 'SYSTEM',
    "entityUeid" VARCHAR(100),
    "description" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "audit_log_ueid_key" ON "audit_log"("ueid");

-- CreateIndex
CREATE INDEX "audit_log_action_idx" ON "audit_log"("action");

-- CreateIndex
CREATE INDEX "audit_log_actor_idx" ON "audit_log"("actor");

-- CreateIndex
CREATE INDEX "audit_log_entityUeid_idx" ON "audit_log"("entityUeid");

-- CreateIndex
CREATE INDEX "audit_log_createdAt_idx" ON "audit_log"("createdAt");
