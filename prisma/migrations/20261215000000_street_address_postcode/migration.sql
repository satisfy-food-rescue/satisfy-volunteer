-- A full address on sign-ups and profiles, for the CRM: the street address
-- and postcode beside the suburb that was already asked for. Empty for
-- everyone who signed up before, or from an app build that does not ask.
ALTER TABLE "Application" ADD COLUMN "streetAddress" TEXT,
ADD COLUMN "postcode" TEXT;
ALTER TABLE "Volunteer" ADD COLUMN "streetAddress" TEXT,
ADD COLUMN "postcode" TEXT;
