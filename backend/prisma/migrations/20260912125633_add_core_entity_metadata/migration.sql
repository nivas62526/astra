/*
  Warnings:

  - You are about to drop the `astra_user` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `system_config` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[ueid]` on the table `conversation` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[ueid]` on the table `message` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `ueid` to the `conversation` table without a default value. This is not possible if the table is not empty.
  - Added the required column `ueid` to the `message` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "conversation" ADD COLUMN     "confidence" DECIMAL(5,4),
ADD COLUMN     "dataQuality" DECIMAL(5,4),
ADD COLUMN     "deletedAt" TIMESTAMPTZ(6),
ADD COLUMN     "entityType" VARCHAR(50) NOT NULL DEFAULT 'CONVERSATION',
ADD COLUMN     "source" VARCHAR(150),
ADD COLUMN     "ueid" VARCHAR(100) NOT NULL,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "message" ADD COLUMN     "confidence" DECIMAL(5,4),
ADD COLUMN     "dataQuality" DECIMAL(5,4),
ADD COLUMN     "deletedAt" TIMESTAMPTZ(6),
ADD COLUMN     "entityType" VARCHAR(50) NOT NULL DEFAULT 'MESSAGE',
ADD COLUMN     "source" VARCHAR(150),
ADD COLUMN     "ueid" VARCHAR(100) NOT NULL,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- DropTable
DROP TABLE "astra_user";

-- DropTable
DROP TABLE "system_config";

-- CreateIndex
CREATE UNIQUE INDEX "conversation_ueid_key" ON "conversation"("ueid");

-- CreateIndex
CREATE INDEX "conversation_entityType_idx" ON "conversation"("entityType");

-- CreateIndex
CREATE UNIQUE INDEX "message_ueid_key" ON "message"("ueid");

-- CreateIndex
CREATE INDEX "message_status_idx" ON "message"("status");

-- CreateIndex
CREATE INDEX "message_entityType_idx" ON "message"("entityType");
