-- CreateEnum
CREATE TYPE "AutomationTaskStatus" AS ENUM (
  ''PENDING_APPROVAL'',
  ''APPROVED'',
  ''REJECTED'',
  ''EXECUTING'',
  ''COMPLETED'',
  ''FAILED'',
  ''CANCELLATION_REQUESTED'',
  ''CANCELLED''
);

-- CreateEnum
CREATE TYPE "AutomationTaskExecutionStatus" AS ENUM (
  ''STARTED'',
  ''DISPATCHED'',
  ''RUNNING'',
  ''COMPLETED'',
  ''FAILED'',
  ''TIMED_OUT''
);

-- CreateTable
CREATE TABLE "automation_task" (
  "id"               UUID         NOT NULL DEFAULT gen_random_uuid(),
  "ueid"             VARCHAR(100) NOT NULL,
  "entityType"       VARCHAR(50)  NOT NULL DEFAULT ''AUTOMATION_TASK'',
  "userId"           UUID         NOT NULL,
  "actorUeid"        VARCHAR(100) NOT NULL,
  "actionType"       VARCHAR(100) NOT NULL,
  "summary"          VARCHAR(500) NOT NULL,
  "parameters"       JSONB,
  "status"           "AutomationTaskStatus" NOT NULL DEFAULT ''PENDING_APPROVAL'',
  "approvedBy"       VARCHAR(100),
  "approvedAt"       TIMESTAMPTZ(6),
  "rejectedBy"       VARCHAR(100),
  "rejectedAt"       TIMESTAMPTZ(6),
  "rejectReason"     VARCHAR(500),
  "scheduledAt"      TIMESTAMPTZ(6),
  "recurring"        BOOLEAN      NOT NULL DEFAULT false,
  "cronExpr"         VARCHAR(100),
  "result"           JSONB,
  "failureReason"    VARCHAR(1000),
  "startedAt"        TIMESTAMPTZ(6),
  "completedAt"      TIMESTAMPTZ(6),
  "targetDeviceUeid" VARCHAR(100),
  "createdAt"        TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updatedAt"        TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "automation_task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_task_execution" (
  "id"            UUID         NOT NULL DEFAULT gen_random_uuid(),
  "ueid"          VARCHAR(100) NOT NULL,
  "entityType"    VARCHAR(50)  NOT NULL DEFAULT ''AUTOMATION_TASK_EXECUTION'',
  "taskId"        UUID         NOT NULL,
  "attempt"       INTEGER      NOT NULL DEFAULT 1,
  "status"        "AutomationTaskExecutionStatus" NOT NULL DEFAULT ''STARTED'',
  "deviceUeid"    VARCHAR(100),
  "progressNote"  VARCHAR(500),
  "result"        JSONB,
  "failureReason" VARCHAR(1000),
  "errorCode"     VARCHAR(100),
  "startedAt"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "completedAt"   TIMESTAMPTZ(6),
  "timedOutAt"    TIMESTAMPTZ(6),
  CONSTRAINT "automation_task_execution_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "automation_task_ueid_key"           ON "automation_task"("ueid");
CREATE INDEX "automation_task_status_idx"                ON "automation_task"("status");
CREATE INDEX "automation_task_actorUeid_idx"             ON "automation_task"("actorUeid");
CREATE INDEX "automation_task_actionType_idx"            ON "automation_task"("actionType");
CREATE INDEX "automation_task_scheduledAt_idx"           ON "automation_task"("scheduledAt");
CREATE INDEX "automation_task_userId_status_idx"         ON "automation_task"("userId", "status");
CREATE INDEX "automation_task_createdAt_idx"             ON "automation_task"("createdAt");
CREATE UNIQUE INDEX "automation_task_execution_ueid_key" ON "automation_task_execution"("ueid");
CREATE INDEX "automation_task_execution_taskId_idx"      ON "automation_task_execution"("taskId");
CREATE INDEX "automation_task_execution_status_idx"      ON "automation_task_execution"("status");
CREATE INDEX "automation_task_execution_startedAt_idx"   ON "automation_task_execution"("startedAt");

-- ForeignKeys
ALTER TABLE "automation_task"
  ADD CONSTRAINT "automation_task_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "astra_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "automation_task_execution"
  ADD CONSTRAINT "automation_task_execution_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "automation_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
