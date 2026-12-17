-- Admin → System settings, stored on the existing single platform_settings row.
-- Additive and IDEMPOTENT; NULL means "all defaults".
ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "systemSettings" JSONB;
