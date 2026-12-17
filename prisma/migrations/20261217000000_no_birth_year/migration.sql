-- Year of birth is no longer asked for (Dec 2026), so nobody is seen to be
-- chosen by age. Clear what was collected. The columns stay until a later
-- release, so the image running during a deploy keeps working.
UPDATE "Volunteer" SET "birthYear" = NULL WHERE "birthYear" IS NOT NULL;
UPDATE "Application" SET "birthYear" = NULL WHERE "birthYear" IS NOT NULL;
