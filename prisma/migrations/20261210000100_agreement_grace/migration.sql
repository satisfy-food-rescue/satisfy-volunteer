-- A new version of an agreement, such as the job description, can give
-- volunteers who accepted an earlier version until a date to accept it
-- again, without it stopping their bookings in the meantime.
ALTER TABLE "Document" ADD COLUMN "graceUntil" DATE;
