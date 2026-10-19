-- CreateEnum
CREATE TYPE "RoleKind" AS ENUM ('STAFF', 'AGENT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "accessRoleId" UUID,
ADD COLUMN     "branchIds" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "permissionOverrides" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "AccessRole" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "kind" "RoleKind" NOT NULL,
    "builtInKey" TEXT,
    "permissions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccessRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccessRole_tenantId_name_key" ON "AccessRole"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "AccessRole_tenantId_builtInKey_key" ON "AccessRole"("tenantId", "builtInKey");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_accessRoleId_fkey" FOREIGN KEY ("accessRoleId") REFERENCES "AccessRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRole" ADD CONSTRAINT "AccessRole_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
