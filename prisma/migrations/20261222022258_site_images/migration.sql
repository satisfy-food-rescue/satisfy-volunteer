-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "siteInductionImages" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "SiteForm" ADD COLUMN     "images" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "SiteImage" (
    "id" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteImage_createdAt_idx" ON "SiteImage"("createdAt");

-- AddForeignKey
ALTER TABLE "SiteImage" ADD CONSTRAINT "SiteImage_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "Volunteer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
