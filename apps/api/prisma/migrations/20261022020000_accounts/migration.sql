-- CreateEnum
CREATE TYPE "LedgerGroup" AS ENUM ('CASH', 'BANK', 'CUSTOMER', 'SUPPLIER', 'DIRECT_INCOME', 'INDIRECT_INCOME', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'DUTIES_TAXES', 'CURRENT_ASSET', 'CURRENT_LIABILITY', 'CAPITAL', 'SUSPENSE');

-- CreateEnum
CREATE TYPE "VoucherType" AS ENUM ('RECEIPT', 'PAYMENT', 'EXPENSE', 'INCOME', 'CONTRA', 'JOURNAL', 'SALES', 'CREDIT_NOTE', 'DEBIT_NOTE');

-- CreateTable
CREATE TABLE "Ledger" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "group" "LedgerGroup" NOT NULL,
    "systemKey" TEXT,
    "partyId" UUID,
    "agentId" UUID,
    "leaseholderId" UUID,
    "openingBalancePaise" BIGINT NOT NULL DEFAULT 0,
    "openingDate" DATE,
    "bankName" TEXT,
    "bankAccountNumber" TEXT,
    "bankIfsc" TEXT,
    "tallyName" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Voucher" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID,
    "type" "VoucherType" NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "narration" TEXT NOT NULL,
    "reference" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "sourceType" TEXT,
    "sourceId" UUID,
    "reversalOfId" UUID,
    "totalPaise" BIGINT NOT NULL,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Voucher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoucherLine" (
    "id" UUID NOT NULL,
    "voucherId" UUID NOT NULL,
    "ledgerId" UUID NOT NULL,
    "debitPaise" BIGINT NOT NULL DEFAULT 0,
    "creditPaise" BIGINT NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "VoucherLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoucherSequence" (
    "tenantId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "type" "VoucherType" NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "VoucherSequence_pkey" PRIMARY KEY ("tenantId","fy","type")
);

-- CreateIndex
CREATE INDEX "Ledger_tenantId_group_idx" ON "Ledger"("tenantId", "group");

-- CreateIndex
CREATE UNIQUE INDEX "Ledger_tenantId_name_key" ON "Ledger"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Ledger_tenantId_systemKey_key" ON "Ledger"("tenantId", "systemKey");

-- CreateIndex
CREATE UNIQUE INDEX "Ledger_tenantId_partyId_key" ON "Ledger"("tenantId", "partyId");

-- CreateIndex
CREATE UNIQUE INDEX "Ledger_tenantId_agentId_key" ON "Ledger"("tenantId", "agentId");

-- CreateIndex
CREATE UNIQUE INDEX "Ledger_tenantId_leaseholderId_key" ON "Ledger"("tenantId", "leaseholderId");

-- CreateIndex
CREATE UNIQUE INDEX "Voucher_reversalOfId_key" ON "Voucher"("reversalOfId");

-- CreateIndex
CREATE INDEX "Voucher_tenantId_date_idx" ON "Voucher"("tenantId", "date");

-- CreateIndex
CREATE INDEX "Voucher_tenantId_sourceType_sourceId_idx" ON "Voucher"("tenantId", "sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Voucher_tenantId_number_key" ON "Voucher"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Voucher_tenantId_fy_type_seq_key" ON "Voucher"("tenantId", "fy", "type", "seq");

-- CreateIndex
CREATE INDEX "VoucherLine_ledgerId_idx" ON "VoucherLine"("ledgerId");

-- CreateIndex
CREATE INDEX "VoucherLine_voucherId_idx" ON "VoucherLine"("voucherId");

-- AddForeignKey
ALTER TABLE "Ledger" ADD CONSTRAINT "Ledger_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "Voucher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherLine" ADD CONSTRAINT "VoucherLine_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherLine" ADD CONSTRAINT "VoucherLine_ledgerId_fkey" FOREIGN KEY ("ledgerId") REFERENCES "Ledger"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

