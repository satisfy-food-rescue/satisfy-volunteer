-- What every regular role needs (induction, shared training, agreements, the
-- Ministry of Justice check) applies to the new regular roles too. Role
-- arrays are kept in display order, so the new roles go in after WAREHOUSE.
UPDATE "TrainingModule"
SET "requiredRoles" = ARRAY(
  SELECT r FROM unnest("requiredRoles" || ARRAY['DISTRIBUTION', 'SITE_SUPPORT']::"VolunteerRole"[]) AS r
  GROUP BY r ORDER BY array_position(enum_range(NULL::"VolunteerRole"), r)
)
WHERE "requiredRoles" @> ARRAY['WAREHOUSE', 'DRIVERS_ASSISTANT', 'VOLUNTEER_DRIVER']::"VolunteerRole"[];

UPDATE "Document"
SET "roles" = ARRAY(
  SELECT r FROM unnest("roles" || ARRAY['DISTRIBUTION', 'SITE_SUPPORT']::"VolunteerRole"[]) AS r
  GROUP BY r ORDER BY array_position(enum_range(NULL::"VolunteerRole"), r)
)
WHERE "kind" = 'AGREEMENT'
  AND "roles" @> ARRAY['WAREHOUSE', 'DRIVERS_ASSISTANT', 'VOLUNTEER_DRIVER']::"VolunteerRole"[];

UPDATE "Settings"
SET "mojCheckRoles" = ARRAY(
  SELECT r FROM unnest("mojCheckRoles" || ARRAY['DISTRIBUTION', 'SITE_SUPPORT']::"VolunteerRole"[]) AS r
  GROUP BY r ORDER BY array_position(enum_range(NULL::"VolunteerRole"), r)
)
WHERE "mojCheckRoles" @> ARRAY['WAREHOUSE', 'DRIVERS_ASSISTANT', 'VOLUNTEER_DRIVER']::"VolunteerRole"[];
