-- CreateIndex
CREATE INDEX "Bilty_tenantId_consignorPartyId_idx" ON "Bilty"("tenantId", "consignorPartyId");

-- CreateIndex
CREATE INDEX "Bilty_tenantId_consigneePartyId_idx" ON "Bilty"("tenantId", "consigneePartyId");

-- CreateIndex
CREATE INDEX "Load_leaseId_idx" ON "Load"("leaseId");

-- CreateIndex
CREATE INDEX "Requirement_tenantId_partyId_idx" ON "Requirement"("tenantId", "partyId");

