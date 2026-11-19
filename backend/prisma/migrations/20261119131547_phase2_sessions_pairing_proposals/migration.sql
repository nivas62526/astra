-- CreateTable
CREATE TABLE "user_credential" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'USER_CREDENTIAL',
    "userUeid" VARCHAR(100) NOT NULL,
    "algorithm" VARCHAR(30) NOT NULL DEFAULT 'scrypt',
    "passwordHash" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_credential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_session" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'AUTH_SESSION',
    "userUeid" VARCHAR(100) NOT NULL,
    "tokenHash" VARCHAR(128) NOT NULL,
    "client" VARCHAR(30),
    "deviceUeid" VARCHAR(100),
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "lastUsedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_pairing" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'DEVICE_PAIRING',
    "userUeid" VARCHAR(100) NOT NULL,
    "codeHash" VARCHAR(128) NOT NULL,
    "client" VARCHAR(30) NOT NULL,
    "deviceId" VARCHAR(200) NOT NULL,
    "displayName" VARCHAR(150),
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_pairing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_proposal" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'TRADE_PROPOSAL',
    "ownerUeid" VARCHAR(100) NOT NULL,
    "instrumentSymbol" VARCHAR(50) NOT NULL,
    "exchange" VARCHAR(20) NOT NULL,
    "assetType" VARCHAR(30) NOT NULL,
    "currency" VARCHAR(10) NOT NULL,
    "interval" VARCHAR(10) NOT NULL,
    "side" VARCHAR(10) NOT NULL,
    "entryPrice" DOUBLE PRECISION NOT NULL,
    "stopPrice" DOUBLE PRECISION NOT NULL,
    "targetPrice" DOUBLE PRECISION NOT NULL,
    "quantity" INTEGER NOT NULL,
    "rationale" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "source" VARCHAR(100) NOT NULL,
    "sourceSnapshotAt" TIMESTAMPTZ(6) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING_VALIDATION',
    "riskScore" DOUBLE PRECISION,
    "riskLevel" VARCHAR(20),
    "decisionReasons" JSONB,
    "validations" JSONB,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "decidedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trade_proposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_credential_ueid_key" ON "user_credential"("ueid");

-- CreateIndex
CREATE UNIQUE INDEX "user_credential_userUeid_key" ON "user_credential"("userUeid");

-- CreateIndex
CREATE UNIQUE INDEX "auth_session_ueid_key" ON "auth_session"("ueid");

-- CreateIndex
CREATE UNIQUE INDEX "auth_session_tokenHash_key" ON "auth_session"("tokenHash");

-- CreateIndex
CREATE INDEX "auth_session_userUeid_revokedAt_idx" ON "auth_session"("userUeid", "revokedAt");

-- CreateIndex
CREATE INDEX "auth_session_deviceUeid_idx" ON "auth_session"("deviceUeid");

-- CreateIndex
CREATE INDEX "auth_session_expiresAt_idx" ON "auth_session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "device_pairing_ueid_key" ON "device_pairing"("ueid");

-- CreateIndex
CREATE UNIQUE INDEX "device_pairing_codeHash_key" ON "device_pairing"("codeHash");

-- CreateIndex
CREATE INDEX "device_pairing_userUeid_expiresAt_idx" ON "device_pairing"("userUeid", "expiresAt");

-- CreateIndex
CREATE INDEX "device_pairing_expiresAt_idx" ON "device_pairing"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "trade_proposal_ueid_key" ON "trade_proposal"("ueid");

-- CreateIndex
CREATE INDEX "trade_proposal_ownerUeid_createdAt_idx" ON "trade_proposal"("ownerUeid", "createdAt");

-- CreateIndex
CREATE INDEX "trade_proposal_status_idx" ON "trade_proposal"("status");

-- CreateIndex
CREATE INDEX "trade_proposal_instrumentSymbol_createdAt_idx" ON "trade_proposal"("instrumentSymbol", "createdAt");

-- AddForeignKey
ALTER TABLE "user_credential" ADD CONSTRAINT "user_credential_userUeid_fkey" FOREIGN KEY ("userUeid") REFERENCES "astra_user"("ueid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_userUeid_fkey" FOREIGN KEY ("userUeid") REFERENCES "astra_user"("ueid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_pairing" ADD CONSTRAINT "device_pairing_userUeid_fkey" FOREIGN KEY ("userUeid") REFERENCES "astra_user"("ueid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_proposal" ADD CONSTRAINT "trade_proposal_ownerUeid_fkey" FOREIGN KEY ("ownerUeid") REFERENCES "astra_user"("ueid") ON DELETE CASCADE ON UPDATE CASCADE;
