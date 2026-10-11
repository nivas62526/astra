-- Reintroduce the controlled-system user record that the prior core metadata
-- migration deliberately removed, now as ASTRA's identity foundation.
ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'SUSPENDED';
ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'SOFT_DELETED';

CREATE TABLE "astra_user" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'USER',
    "username" VARCHAR(100) NOT NULL,
    "displayName" VARCHAR(150) NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "metadata" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "astra_user_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "astra_user_ueid_key" ON "astra_user"("ueid");
CREATE UNIQUE INDEX "astra_user_username_key" ON "astra_user"("username");
CREATE INDEX "astra_user_status_idx" ON "astra_user"("status");

CREATE TYPE "PermissionAction" AS ENUM ('READ', 'WRITE', 'EXECUTE', 'AUTOMATE', 'TRADE', 'ADMIN');

CREATE TABLE "role" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "role_ueid_key" ON "role"("ueid");
CREATE UNIQUE INDEX "role_name_key" ON "role"("name");

CREATE TABLE "permission" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "code" VARCHAR(200) NOT NULL,
    "resource" VARCHAR(100) NOT NULL,
    "action" "PermissionAction" NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "permission_ueid_key" ON "permission"("ueid");
CREATE UNIQUE INDEX "permission_code_key" ON "permission"("code");
CREATE UNIQUE INDEX "permission_resource_action_key" ON "permission"("resource", "action");
CREATE INDEX "permission_resource_action_idx" ON "permission"("resource", "action");

CREATE TABLE "user_role" (
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_role_pkey" PRIMARY KEY ("userId", "roleId")
);

CREATE INDEX "user_role_roleId_idx" ON "user_role"("roleId");

CREATE TABLE "role_permission" (
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("roleId", "permissionId")
);

CREATE INDEX "role_permission_permissionId_idx" ON "role_permission"("permissionId");

ALTER TABLE "user_role"
    ADD CONSTRAINT "user_role_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "astra_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_role"
    ADD CONSTRAINT "user_role_roleId_fkey"
    FOREIGN KEY ("roleId") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "role_permission"
    ADD CONSTRAINT "role_permission_roleId_fkey"
    FOREIGN KEY ("roleId") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "role_permission"
    ADD CONSTRAINT "role_permission_permissionId_fkey"
    FOREIGN KEY ("permissionId") REFERENCES "permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
