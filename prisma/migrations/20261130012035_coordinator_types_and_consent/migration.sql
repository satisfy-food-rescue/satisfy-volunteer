-- CreateEnum
CREATE TYPE "CoordinatorType" AS ENUM ('GLOBAL', 'HARVEST', 'VOLUNTEER');

-- AlterTable
ALTER TABLE "Volunteer" ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "coordinatorType" "CoordinatorType" NOT NULL DEFAULT 'GLOBAL',
ADD COLUMN     "photoConsent" BOOLEAN,
ADD COLUMN     "videoConsent" BOOLEAN;
