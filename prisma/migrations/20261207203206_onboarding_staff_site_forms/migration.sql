-- CreateEnum
CREATE TYPE "RegularFrequency" AS ENUM ('WEEKLY', 'FORTNIGHTLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "SiteFormStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'NEEDS_UPDATE');

-- AlterEnum
ALTER TYPE "AccountRole" ADD VALUE 'STAFF';

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'WAITLISTED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EmailKind" ADD VALUE 'APPLICATION_WAITLISTED';
ALTER TYPE "EmailKind" ADD VALUE 'APPLICATION_DECLINED';
ALTER TYPE "EmailKind" ADD VALUE 'STAFF_CHANGED';
ALTER TYPE "EmailKind" ADD VALUE 'STAFF_ASSIGNED';
ALTER TYPE "EmailKind" ADD VALUE 'SESSION_TRAINER';

-- AlterEnum
ALTER TYPE "VolunteerRole" ADD VALUE 'STAFF';

-- AlterTable
ALTER TABLE "RegularSlot" ADD COLUMN     "frequency" "RegularFrequency" NOT NULL DEFAULT 'WEEKLY',
ADD COLUMN     "startsOn" DATE,
ADD COLUMN     "weekOfMonth" INTEGER;

-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "mapUrl" TEXT,
ADD COLUMN     "staffId" TEXT;

-- AlterTable
ALTER TABLE "TrainingSession" ADD COLUMN     "trainerId" TEXT;

-- AlterTable
ALTER TABLE "Volunteer" ADD COLUMN     "firstAidExpiresOn" DATE,
ADD COLUMN     "firstAidOn" DATE;

-- CreateTable
CREATE TABLE "StaffSlot" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "staffId" TEXT NOT NULL,

    CONSTRAINT "StaffSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteForm" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "status" "SiteFormStatus" NOT NULL DEFAULT 'DRAFT',
    "siteName" TEXT,
    "visitedOn" DATE,
    "completedBy" TEXT,
    "reviewedBy" TEXT,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "contacts" JSONB NOT NULL DEFAULT '[]',
    "glossary" JSONB NOT NULL DEFAULT '[]',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteForm_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StaffSlot_staffId_idx" ON "StaffSlot"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffSlot_templateId_weekday_key" ON "StaffSlot"("templateId", "weekday");

-- CreateIndex
CREATE UNIQUE INDEX "SiteForm_shiftId_key" ON "SiteForm"("shiftId");

-- CreateIndex
CREATE INDEX "Shift_staffId_idx" ON "Shift"("staffId");

-- CreateIndex
CREATE INDEX "TrainingSession_trainerId_idx" ON "TrainingSession"("trainerId");

-- AddForeignKey
ALTER TABLE "StaffSlot" ADD CONSTRAINT "StaffSlot_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ShiftTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSlot" ADD CONSTRAINT "StaffSlot_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Volunteer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Volunteer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteForm" ADD CONSTRAINT "SiteForm_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteForm" ADD CONSTRAINT "SiteForm_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "Volunteer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSession" ADD CONSTRAINT "TrainingSession_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "Volunteer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
