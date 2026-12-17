-- A grace period for the Ministry of Justice check, for everyone already on
-- the system when it starts (the go-live import).
ALTER TABLE "Settings" ADD COLUMN "mojGraceFrom" DATE, ADD COLUMN "mojGraceUntil" DATE;
