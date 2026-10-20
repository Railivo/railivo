-- AlterTable
ALTER TABLE "Collection" ADD COLUMN     "receiptNumber" TEXT;

-- CreateTable
CREATE TABLE "ReceiptSequence" (
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "ReceiptSequence_pkey" PRIMARY KEY ("tenantId","branchId","fy")
);

-- CreateIndex
CREATE UNIQUE INDEX "Collection_tenantId_receiptNumber_key" ON "Collection"("tenantId", "receiptNumber");

