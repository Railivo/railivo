-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "hideAmounts" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "roundOffPaise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Collection" ADD COLUMN     "tdsPaise" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "CompanyProfile" ADD COLUMN     "hideAmountsOnCopies" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "roundOffTotals" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "BiltyGoodsLine" (
    "id" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "packing" TEXT,
    "packages" INTEGER,
    "weightGrams" INTEGER,
    "hsnCode" TEXT,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "BiltyGoodsLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BiltyGoodsLine_biltyId_idx" ON "BiltyGoodsLine"("biltyId");

-- AddForeignKey
ALTER TABLE "BiltyGoodsLine" ADD CONSTRAINT "BiltyGoodsLine_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE CASCADE ON UPDATE CASCADE;
