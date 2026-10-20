-- CreateEnum
CREATE TYPE "PhotoCategory" AS ENUM ('PARCEL', 'PACKING', 'LOADING', 'ARRIVAL', 'DAMAGE', 'POD', 'OTHER');

-- CreateTable
CREATE TABLE "Photo" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "biltyId" UUID,
    "loadId" UUID,
    "category" "PhotoCategory" NOT NULL,
    "caption" TEXT,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "takenById" UUID,
    "takenByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedReason" TEXT,
    "removedById" UUID,

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Photo_tenantId_createdAt_idx" ON "Photo"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "Photo_tenantId_biltyId_idx" ON "Photo"("tenantId", "biltyId");

-- CreateIndex
CREATE INDEX "Photo_tenantId_loadId_idx" ON "Photo"("tenantId", "loadId");

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE SET NULL ON UPDATE CASCADE;

