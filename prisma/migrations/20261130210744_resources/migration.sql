-- Resources: policies stop being ticked and sit with guides, videos and
-- anything else from Satisfy. Agreements stand alone.
ALTER TYPE "DocumentKind" ADD VALUE 'GUIDE';
ALTER TYPE "DocumentKind" ADD VALUE 'OTHER';

ALTER TYPE "EmailKind" ADD VALUE 'RESOURCE_ADDED';

-- The "policy to read" messages are gone; drop any custom wording for them.
DELETE FROM "EmailTemplate" WHERE "key" IN ('policy-updated', 'policy-updated-push');
