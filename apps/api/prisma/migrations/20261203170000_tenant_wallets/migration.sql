-- CreateTable
CREATE TABLE "TenantWallet" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "balancePaise" INTEGER NOT NULL DEFAULT 0,
    "creditLimitPaise" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantWalletEntry" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "entryDate" DATE NOT NULL,
    "periodMonth" TEXT,
    "mode" "PaymentMode",
    "reference" TEXT,
    "note" TEXT,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "TenantWalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantWallet_tenantId_key" ON "TenantWallet"("tenantId");

-- CreateIndex
CREATE INDEX "TenantWalletEntry_walletId_createdAt_idx" ON "TenantWalletEntry"("walletId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TenantWalletEntry_walletId_kind_periodMonth_key" ON "TenantWalletEntry"("walletId", "kind", "periodMonth");

-- AddForeignKey
ALTER TABLE "TenantWalletEntry" ADD CONSTRAINT "TenantWalletEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "TenantWallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

