-- AlterTable
ALTER TABLE "Photo" ADD COLUMN     "claimId" UUID;

-- CreateIndex
CREATE INDEX "Photo_tenantId_claimId_idx" ON "Photo"("tenantId", "claimId");

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "Claim"("id") ON DELETE SET NULL ON UPDATE CASCADE;

