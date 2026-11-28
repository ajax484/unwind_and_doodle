-- Migration: Granular Staff RBAC (ADM-RBAC-1)
-- Extends organization_members and organization_invitations with per-area permissions,
-- account active/disabled lifecycle fields, and cached staff identity for audit attribution.

-- 1. Extend organization_members
ALTER TABLE public.organization_members
  ADD COLUMN IF NOT EXISTS allowed_areas TEXT[] NULL,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS disabled_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS display_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS email TEXT NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organization_members_allowed_areas_check'
  ) THEN
    ALTER TABLE public.organization_members
      ADD CONSTRAINT organization_members_allowed_areas_check
      CHECK (
        allowed_areas IS NULL
        OR allowed_areas <@ ARRAY['orders', 'products', 'reviews', 'email', 'delivery_fees', 'settings', 'reports']::TEXT[]
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_org_members_org_active
  ON public.organization_members (organization_id, is_active);

-- 2. Extend organization_invitations so invited staff inherit area permissions on accept
ALTER TABLE public.organization_invitations
  ADD COLUMN IF NOT EXISTS allowed_areas TEXT[] NULL,
  ADD COLUMN IF NOT EXISTS display_name TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organization_invitations_allowed_areas_check'
  ) THEN
    ALTER TABLE public.organization_invitations
      ADD CONSTRAINT organization_invitations_allowed_areas_check
      CHECK (
        allowed_areas IS NULL
        OR allowed_areas <@ ARRAY['orders', 'products', 'reviews', 'email', 'delivery_fees', 'settings', 'reports']::TEXT[]
      );
  END IF;
END $$;
