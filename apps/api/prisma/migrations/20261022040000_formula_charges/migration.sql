-- AlterTable
ALTER TABLE "BiltyCharge" ADD COLUMN     "overridden" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ChargeType" ADD COLUMN     "allowOverride" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "applyWhen" TEXT,
ADD COLUMN     "autoApply" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "formula" TEXT,
ADD COLUMN     "maxAmountPaise" INTEGER,
ADD COLUMN     "minAmountPaise" INTEGER;

