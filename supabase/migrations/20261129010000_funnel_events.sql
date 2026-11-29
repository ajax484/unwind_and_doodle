-- Migration: First-Party Conversion Funnel Events (TRK-1)
-- Tracks product_viewed, added_to_cart, checkout_started, payment_initiated, purchase_completed
-- for end-to-end funnel reporting in /admin/analytics.

CREATE TABLE IF NOT EXISTS public.funnel_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  customer_id UUID NULL REFERENCES public.customers(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'product_viewed',
      'added_to_cart',
      'checkout_started',
      'payment_initiated',
      'purchase_completed'
    )
  ),
  product_id UUID NULL REFERENCES public.products(id) ON DELETE SET NULL,
  order_id UUID NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  value NUMERIC(12, 2) NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_funnel_events_org_type_created
  ON public.funnel_events (organization_id, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_funnel_events_org_created
  ON public.funnel_events (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_funnel_events_session_type
  ON public.funnel_events (session_id, event_type);

CREATE UNIQUE INDEX IF NOT EXISTS idx_funnel_events_order_purchase_unique
  ON public.funnel_events (order_id, event_type)
  WHERE order_id IS NOT NULL AND event_type = 'purchase_completed';

ALTER TABLE public.funnel_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS funnel_events_admin_read ON public.funnel_events;
CREATE POLICY funnel_events_admin_read ON public.funnel_events
  FOR SELECT
  USING (public.is_organization_member(organization_id));
