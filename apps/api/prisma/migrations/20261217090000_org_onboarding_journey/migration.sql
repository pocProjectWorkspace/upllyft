-- Organisation onboarding journey. Additive, defaulted and IDEMPOTENT.
-- Every existing organisation becomes ACTIVE (the column default), so nothing changes
-- for current customers; only orgs created from the admin console start at INVITED.

DO $$ BEGIN
  CREATE TYPE "OrgLifecycleStatus" AS ENUM ('INVITED', 'SETTING_UP', 'IN_REVIEW', 'ACTIVE', 'SUSPENDED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "status" "OrgLifecycleStatus" NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "setupSubmittedAt" TIMESTAMP(3);
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "activatedAt" TIMESTAMP(3);
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "activatedById" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "reviewNote" TEXT;

-- Contact details collected during setup.
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "contactEmail" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "contactPhone" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "registrationNumber" TEXT;

CREATE INDEX IF NOT EXISTS "Organization_status_idx" ON "Organization"("status");
