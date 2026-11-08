-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "escalatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TaskRule" ADD COLUMN     "escalateAfterHours" INTEGER,
ADD COLUMN     "escalateToRoleId" UUID,
ADD COLUMN     "escalateToUserId" UUID;

