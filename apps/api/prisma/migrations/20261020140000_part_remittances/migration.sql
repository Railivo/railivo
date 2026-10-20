-- Remittances can now settle collections partly (docs/decisions/0010). Each settlement is an
-- allocation; the collection keeps a running remittedPaise.

-- CreateTable
CREATE TABLE "RemittanceAllocation" (
    "id" UUID NOT NULL,
    "remittanceId" UUID NOT NULL,
    "collectionId" UUID NOT NULL,
    "amountPaise" INTEGER NOT NULL,

    CONSTRAINT "RemittanceAllocation_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Collection" ADD COLUMN "remittedPaise" INTEGER NOT NULL DEFAULT 0;

-- Carry over full settlements made before this change.
INSERT INTO "RemittanceAllocation" ("id", "remittanceId", "collectionId", "amountPaise")
SELECT gen_random_uuid(), "remittanceId", "id", "agentDuePaise"
FROM "Collection"
WHERE "remittanceId" IS NOT NULL;

UPDATE "Collection" c
SET "remittedPaise" = c."agentDuePaise"
FROM "Remittance" r
WHERE c."remittanceId" = r."id" AND r."cancelledAt" IS NULL;

-- DropForeignKey
ALTER TABLE "Collection" DROP CONSTRAINT "Collection_remittanceId_fkey";

-- DropIndex
DROP INDEX "Collection_tenantId_agentId_remittanceId_idx";

-- AlterTable
ALTER TABLE "Collection" DROP COLUMN "remittanceId";

-- CreateIndex
CREATE INDEX "Collection_tenantId_agentId_idx" ON "Collection"("tenantId", "agentId");

-- CreateIndex
CREATE INDEX "RemittanceAllocation_collectionId_idx" ON "RemittanceAllocation"("collectionId");

-- CreateIndex
CREATE INDEX "RemittanceAllocation_remittanceId_idx" ON "RemittanceAllocation"("remittanceId");

-- AddForeignKey
ALTER TABLE "RemittanceAllocation" ADD CONSTRAINT "RemittanceAllocation_remittanceId_fkey" FOREIGN KEY ("remittanceId") REFERENCES "Remittance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceAllocation" ADD CONSTRAINT "RemittanceAllocation_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
