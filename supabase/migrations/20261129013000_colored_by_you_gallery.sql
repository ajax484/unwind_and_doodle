-- Migration: Colored by You Gallery (REV-5)
-- Stores customer-submitted colored pages (from /gallery or consented review photos)
-- with mandatory permission flag, first-name-only attribution, and admin moderation.

CREATE TABLE IF NOT EXISTS public.colored_gallery_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id UUID NULL REFERENCES public.products(id) ON DELETE SET NULL,
  customer_id UUID NULL REFERENCES public.customers(id) ON DELETE SET NULL,
  review_id UUID NULL REFERENCES public.reviews(id) ON DELETE SET NULL,
  first_name TEXT NOT NULL,
  caption TEXT NULL,
  image_url TEXT NOT NULL,
  storage_path TEXT NULL,
  permission_granted BOOLEAN NOT NULL CHECK (permission_granted = true),
  source TEXT NOT NULL DEFAULT 'gallery_form' CHECK (source IN ('gallery_form', 'review', 'admin')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  moderation_note TEXT NULL,
  moderated_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_colored_gallery_org_status_created
  ON public.colored_gallery_submissions (organization_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_colored_gallery_product_status
  ON public.colored_gallery_submissions (product_id, status)
  WHERE product_id IS NOT NULL;

ALTER TABLE public.colored_gallery_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS colored_gallery_public_read_approved ON public.colored_gallery_submissions;
CREATE POLICY colored_gallery_public_read_approved ON public.colored_gallery_submissions
  FOR SELECT
  USING (status = 'approved');

DROP POLICY IF EXISTS colored_gallery_admin_all ON public.colored_gallery_submissions;
CREATE POLICY colored_gallery_admin_all ON public.colored_gallery_submissions
  FOR ALL
  USING (public.is_organization_member(organization_id))
  WITH CHECK (public.is_organization_member(organization_id));

-- Record gallery consent on reviews as well
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS gallery_consent BOOLEAN NOT NULL DEFAULT false;

-- Ensure public storage bucket exists for gallery uploads
INSERT INTO storage.buckets (id, name, public)
VALUES ('gallery', 'gallery', true)
ON CONFLICT (id) DO NOTHING;
