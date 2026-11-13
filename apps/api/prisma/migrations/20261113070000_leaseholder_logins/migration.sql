-- AlterTable
ALTER TABLE "User" ADD COLUMN     "leaseholderId" UUID;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_leaseholderId_fkey" FOREIGN KEY ("leaseholderId") REFERENCES "Leaseholder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

