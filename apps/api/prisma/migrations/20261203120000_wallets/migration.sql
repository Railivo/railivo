-- CreateTable
CREATE TABLE "Wallet" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "holder" TEXT NOT NULL,
    "partyId" UUID,
    "agentId" UUID,
    "balancePaise" INTEGER NOT NULL DEFAULT 0,
    "creditLimitPaise" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletEntry" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "entryDate" DATE NOT NULL,
    "mode" "PaymentMode",
    "reference" TEXT,
    "note" TEXT,
    "biltyId" UUID,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "WalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Wallet_tenantId_partyId_key" ON "Wallet"("tenantId", "partyId");

-- CreateIndex
CREATE UNIQUE INDEX "Wallet_tenantId_agentId_key" ON "Wallet"("tenantId", "agentId");

-- CreateIndex
CREATE INDEX "WalletEntry_walletId_createdAt_idx" ON "WalletEntry"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "WalletEntry_tenantId_biltyId_idx" ON "WalletEntry"("tenantId", "biltyId");

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

