-- CreateTable
CREATE TABLE "WorkflowRule" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "toStatus" "ShipmentStatus" NOT NULL,
    "appliesTo" TEXT NOT NULL DEFAULT 'ANY',
    "when" TEXT,
    "require" TEXT,
    "message" TEXT,
    "checklist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "roleIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkflowRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowStep" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "status" "ShipmentStatus" NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "WorkflowStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WorkflowRule_tenantId_toStatus_idx" ON "WorkflowRule"("tenantId", "toStatus");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowStep_tenantId_status_name_key" ON "WorkflowStep"("tenantId", "status", "name");

-- AddForeignKey
ALTER TABLE "WorkflowRule" ADD CONSTRAINT "WorkflowRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

