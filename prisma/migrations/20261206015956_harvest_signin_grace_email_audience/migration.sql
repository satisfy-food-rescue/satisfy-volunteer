-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "signedInAt" TIMESTAMP(3),
ADD COLUMN     "signedOutAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TrainingModule" ADD COLUMN     "graceFrom" DATE,
ADD COLUMN     "graceRoles" "VolunteerRole"[] DEFAULT ARRAY[]::"VolunteerRole"[],
ADD COLUMN     "graceUntil" DATE;

-- CreateTable
CREATE TABLE "EmailAudience" (
    "key" TEXT NOT NULL,
    "volunteerRoles" "VolunteerRole"[] DEFAULT ARRAY[]::"VolunteerRole"[],
    "coordinatorTypes" "CoordinatorType"[] DEFAULT ARRAY[]::"CoordinatorType"[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailAudience_pkey" PRIMARY KEY ("key")
);
