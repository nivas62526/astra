CREATE TABLE "jarvis_device" (
    "id" UUID NOT NULL,
    "ueid" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'JARVIS_DEVICE',
    "userId" UUID NOT NULL,
    "client" VARCHAR(30) NOT NULL,
    "deviceId" VARCHAR(200) NOT NULL,
    "displayName" VARCHAR(150),
    "status" "EntityStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastSeenAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "jarvis_device_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "jarvis_device_ueid_key" ON "jarvis_device"("ueid");
CREATE UNIQUE INDEX "jarvis_device_userId_client_deviceId_key" ON "jarvis_device"("userId", "client", "deviceId");
CREATE INDEX "jarvis_device_userId_status_idx" ON "jarvis_device"("userId", "status");

ALTER TABLE "jarvis_device"
    ADD CONSTRAINT "jarvis_device_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "astra_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
