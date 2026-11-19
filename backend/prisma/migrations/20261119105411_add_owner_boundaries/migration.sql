-- AlterTable
ALTER TABLE "automation_task" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "automation_task_execution" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "conversation" ADD COLUMN     "ownerUeid" VARCHAR(100);

-- AlterTable
ALTER TABLE "knowledge_source" ADD COLUMN     "ownerUeid" VARCHAR(100);

-- Backfill legacy rows so existing local data remains reachable by the first
-- active user. New rows always receive the authenticated actor's UEID.
UPDATE "conversation"
SET "ownerUeid" = (
  SELECT "ueid" FROM "astra_user"
  WHERE "status" = 'ACTIVE' AND "deletedAt" IS NULL
  ORDER BY "createdAt" ASC
  LIMIT 1
)
WHERE "ownerUeid" IS NULL;

UPDATE "knowledge_source"
SET "ownerUeid" = (
  SELECT "ueid" FROM "astra_user"
  WHERE "status" = 'ACTIVE' AND "deletedAt" IS NULL
  ORDER BY "createdAt" ASC
  LIMIT 1
)
WHERE "ownerUeid" IS NULL;

-- CreateIndex
CREATE INDEX "conversation_ownerUeid_idx" ON "conversation"("ownerUeid");

-- CreateIndex
CREATE INDEX "knowledge_source_ownerUeid_idx" ON "knowledge_source"("ownerUeid");

-- AddForeignKey
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_ownerUeid_fkey" FOREIGN KEY ("ownerUeid") REFERENCES "astra_user"("ueid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_source" ADD CONSTRAINT "knowledge_source_ownerUeid_fkey" FOREIGN KEY ("ownerUeid") REFERENCES "astra_user"("ueid") ON DELETE SET NULL ON UPDATE CASCADE;
