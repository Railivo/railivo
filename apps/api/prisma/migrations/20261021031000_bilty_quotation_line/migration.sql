-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "quotationLineId" UUID;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_quotationLineId_fkey" FOREIGN KEY ("quotationLineId") REFERENCES "QuotationLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

