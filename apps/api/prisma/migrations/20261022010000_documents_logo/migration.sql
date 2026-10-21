-- CreateEnum
CREATE TYPE "DocumentOwner" AS ENUM ('PARTY', 'AGENT', 'LEASEHOLDER');

-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('PAN', 'GST_CERTIFICATE', 'ID_PROOF', 'AGREEMENT', 'CANCELLED_CHEQUE', 'OTHER');

-- AlterTable
ALTER TABLE "CompanyProfile" ADD COLUMN     "letterheadKey" TEXT,
ADD COLUMN     "letterheadType" TEXT,
ADD COLUMN     "logoKey" TEXT,
ADD COLUMN     "logoType" TEXT;

-- CreateTable
CREATE TABLE "Document" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ownerType" "DocumentOwner" NOT NULL,
    "ownerId" UUID NOT NULL,
    "kind" "DocumentKind" NOT NULL,
    "number" TEXT,
    "note" TEXT,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" UUID,
    "uploadedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedReason" TEXT,
    "removedById" UUID,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Document_tenantId_ownerType_ownerId_idx" ON "Document"("tenantId", "ownerType", "ownerId");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

