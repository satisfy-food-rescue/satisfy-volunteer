-- New roles from the coordinators' list. Warehouse stays WAREHOUSE in the
-- database (the installed app knows that value) and is shown as "Sorting".
-- Values are added here and used in the next migration, as Postgres cannot
-- use a new enum value in the transaction that adds it.
ALTER TYPE "VolunteerRole" ADD VALUE 'DISTRIBUTION' AFTER 'WAREHOUSE';
ALTER TYPE "VolunteerRole" ADD VALUE 'SITE_SUPPORT' AFTER 'DISTRIBUTION';
