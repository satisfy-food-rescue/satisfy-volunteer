-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EmailKind" ADD VALUE 'HARVEST_LEAD';
ALTER TYPE "EmailKind" ADD VALUE 'SITE_INDUCTION_UPDATED';

-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "leadId" TEXT,
ADD COLUMN     "siteInduction" TEXT,
ADD COLUMN     "siteInductionUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "siteInductionUrl" TEXT;

-- CreateTable
CREATE TABLE "SiteInductionAcceptance" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "volunteerId" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteInductionAcceptance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteInductionAcceptance_volunteerId_idx" ON "SiteInductionAcceptance"("volunteerId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteInductionAcceptance_shiftId_volunteerId_key" ON "SiteInductionAcceptance"("shiftId", "volunteerId");

-- CreateIndex
CREATE INDEX "Shift_leadId_idx" ON "Shift"("leadId");

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Volunteer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteInductionAcceptance" ADD CONSTRAINT "SiteInductionAcceptance_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteInductionAcceptance" ADD CONSTRAINT "SiteInductionAcceptance_volunteerId_fkey" FOREIGN KEY ("volunteerId") REFERENCES "Volunteer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
