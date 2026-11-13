-- AlterTable
ALTER TABLE "Requirement" ADD COLUMN     "assigneeResponse" TEXT,
ADD COLUMN     "respondedAt" TIMESTAMP(3),
ADD COLUMN     "responseNote" TEXT;

