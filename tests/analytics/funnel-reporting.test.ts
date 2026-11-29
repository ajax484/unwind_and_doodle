import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMockSupabaseClient } from '@tests/mocks/supabase.mock';
import { setServiceSupabaseClient } from '@/lib/supabase/client';
import { recordFunnelEvent, getAnalyticsFunnel } from '@/services/funnel.service';
import { POST as captureFunnelEvent } from '@/app/api/analytics/funnel/route';

describe('Conversion Funnel Reporting (TRK-1)', () => {
  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  const ORG_ID = 'org-unwind-01';
  const PROD_A = '11111111-1111-4111-8111-111111111111';
  const PROD_B = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSupabase = createMockSupabaseClient({
      organizations: [{ id: ORG_ID, name: 'Unwind & Doodle', slug: 'unwind-and-doodle' }],
      products: [
        { id: PROD_A, name: 'Calm Coloring Book' },
        { id: PROD_B, name: 'Doodle Journal' },
      ],
      funnel_events: [],
    });
    setServiceSupabaseClient(mockSupabase as any);
  });

  it('records all 5 funnel stages and computes accurate conversion & drop-off metrics', async () => {
    // 4 sessions view products
    for (const sid of ['s1', 's2', 's3', 's4']) {
      await recordFunnelEvent(mockSupabase as any, {
        organizationId: ORG_ID,
        sessionId: sid,
        eventType: 'product_viewed',
        productId: sid === 's4' ? PROD_B : PROD_A,
      });
    }
    // 2 sessions add to cart
    for (const sid of ['s1', 's2']) {
      await recordFunnelEvent(mockSupabase as any, {
        organizationId: ORG_ID,
        sessionId: sid,
        eventType: 'added_to_cart',
        productId: PROD_A,
      });
    }
    // 2 sessions start checkout
    for (const sid of ['s1', 's2']) {
      await recordFunnelEvent(mockSupabase as any, {
        organizationId: ORG_ID,
        sessionId: sid,
        eventType: 'checkout_started',
      });
    }
    // 1 session initiates payment & completes purchase
    await recordFunnelEvent(mockSupabase as any, {
      organizationId: ORG_ID,
      sessionId: 's1',
      eventType: 'payment_initiated',
      orderId: 'ord-1',
      value: 15000,
    });
    await recordFunnelEvent(mockSupabase as any, {
      organizationId: ORG_ID,
      sessionId: 's1',
      eventType: 'purchase_completed',
      orderId: 'ord-1',
      value: 15000,
    });

    const now = new Date();
    const from = new Date(now.getTime() - 60_000).toISOString();
    const to = new Date(now.getTime() + 60_000).toISOString();

    const funnel = await getAnalyticsFunnel(mockSupabase as any, {
      organizationId: ORG_ID,
      range: {
        preset: 'last_30_days',
        from,
        to,
        previousFrom: from,
        previousTo: from,
        label: 'Last 30 Days',
      },
    });

    expect(funnel.stages).toHaveLength(5);
    expect(funnel.stages[0]).toMatchObject({
      stage: 'product_viewed',
      uniqueSessions: 4,
      conversionFromPrevious: null,
    });
    expect(funnel.stages[1]).toMatchObject({
      stage: 'added_to_cart',
      uniqueSessions: 2,
      conversionFromPrevious: 50,
      dropOffFromPrevious: 50,
    });
    expect(funnel.stages[2]).toMatchObject({
      stage: 'checkout_started',
      uniqueSessions: 2,
      conversionFromPrevious: 100,
      dropOffFromPrevious: 0,
    });
    expect(funnel.stages[3]).toMatchObject({
      stage: 'payment_initiated',
      uniqueSessions: 1,
      conversionFromPrevious: 50,
      dropOffFromPrevious: 50,
    });
    expect(funnel.stages[4]).toMatchObject({
      stage: 'purchase_completed',
      uniqueSessions: 1,
      conversionFromPrevious: 100,
      conversionFromTop: 25,
    });

    expect(funnel.summary.overallConversionRate).toBe(25);
    expect(funnel.summary.cartToCheckoutRate).toBe(100);
    expect(funnel.summary.checkoutToPurchaseRate).toBe(50);

    expect(funnel.topViewedProducts[0]).toMatchObject({
      productId: PROD_A,
      productName: 'Calm Coloring Book',
      views: 3,
      addToCarts: 2,
      viewToCartRate: 66.7,
    });
  });

  it('accepts client-safe funnel events on POST /api/analytics/funnel and blocks spoofed purchase_completed', async () => {
    const validReq = new NextRequest('http://localhost:3000/api/analytics/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType: 'product_viewed',
        sessionId: 'browser-session-123',
        productId: PROD_A,
        value: 12000,
      }),
    });
    const validRes = await captureFunnelEvent(validReq);
    expect(validRes.status).toBe(202);
    expect((mockSupabase._store as any).funnel_events.length).toBe(1);

    const spoofedReq = new NextRequest('http://localhost:3000/api/analytics/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType: 'purchase_completed',
        sessionId: 'browser-session-123',
        value: 999999,
      }),
    });
    const spoofedRes = await captureFunnelEvent(spoofedReq);
    expect(spoofedRes.status).toBe(400);
    expect((mockSupabase._store as any).funnel_events.length).toBe(1);
  });
});
