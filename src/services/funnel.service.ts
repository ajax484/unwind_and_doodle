import { SupabaseClient } from '@supabase/supabase-js';
import { Database, Json } from '../lib/supabase/types';
import {
  FUNNEL_EVENT_TYPES,
  FunnelEventType,
  FunnelAnalyticsData,
  FunnelStageMetric,
  FunnelProductBreakdownItem,
  AnalyticsDateRange,
} from '../types/analytics';

export const FUNNEL_STAGE_LABELS: Record<FunnelEventType, string> = {
  product_viewed: 'Product Viewed',
  added_to_cart: 'Added to Cart',
  checkout_started: 'Checkout Started',
  payment_initiated: 'Payment Initiated',
  purchase_completed: 'Purchase Completed',
};

export interface RecordFunnelEventInput {
  organizationId?: string | null;
  sessionId: string;
  customerId?: string | null;
  eventType: FunnelEventType;
  productId?: string | null;
  orderId?: string | null;
  value?: number | null;
  metadata?: Record<string, unknown>;
}

const VALID_EVENT_SET = new Set<string>(FUNNEL_EVENT_TYPES);

/**
 * Records a first-party conversion funnel event.
 * Non-throwing on duplicate purchase_completed events (idempotent per order).
 */
export async function recordFunnelEvent(
  supabase: SupabaseClient<Database>,
  input: RecordFunnelEventInput
): Promise<{ recorded: boolean; id?: string }> {
  if (!VALID_EVENT_SET.has(input.eventType)) {
    throw new Error(`Invalid funnel event type: ${input.eventType}`);
  }

  const sessionId = (input.sessionId || '').trim();
  if (!sessionId) {
    throw new Error('sessionId is required to record a funnel event');
  }

  let organizationId = input.organizationId || null;
  if (!organizationId) {
    const { data: org } = await supabase
      .from('organizations')
      .select('id')
      .limit(1)
      .maybeSingle();
    organizationId = org?.id || null;
  }

  if (!organizationId) {
    return { recorded: false };
  }

  const { data, error } = await supabase
    .from('funnel_events')
    .insert({
      organization_id: organizationId,
      session_id: sessionId,
      customer_id: input.customerId || null,
      event_type: input.eventType,
      product_id: input.productId || null,
      order_id: input.orderId || null,
      value: typeof input.value === 'number' && Number.isFinite(input.value) ? input.value : null,
      metadata: (input.metadata || {}) as Json,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    // Ignore duplicate purchase_completed constraint violations (idempotent)
    if (error.code === '23505') {
      return { recorded: false };
    }
    console.warn(`[funnel.record_failed] event=${input.eventType}:`, error.message);
    return { recorded: false };
  }

  return { recorded: true, id: data?.id };
}

function round1(num: number): number {
  return Math.round(num * 10) / 10;
}

/**
 * Computes end-to-end 5-stage conversion funnel analytics for `/admin/analytics`.
 */
export async function getAnalyticsFunnel(
  supabase: SupabaseClient<Database>,
  options: {
    organizationId: string;
    range: AnalyticsDateRange;
  }
): Promise<FunnelAnalyticsData> {
  const { organizationId, range } = options;

  const { data: rows, error } = await supabase
    .from('funnel_events')
    .select('event_type, session_id, product_id, order_id, created_at')
    .eq('organization_id', organizationId)
    .gte('created_at', range.from)
    .lte('created_at', range.to);

  if (error) {
    throw new Error(`Failed to fetch funnel analytics: ${error.message}`);
  }

  const eventsByStage = new Map<FunnelEventType, number>();
  const sessionsByStage = new Map<FunnelEventType, Set<string>>();
  for (const stage of FUNNEL_EVENT_TYPES) {
    eventsByStage.set(stage, 0);
    sessionsByStage.set(stage, new Set<string>());
  }

  const productViews = new Map<string, number>();
  const productAdds = new Map<string, number>();

  for (const row of rows || []) {
    const type = row.event_type as FunnelEventType;
    if (!eventsByStage.has(type)) continue;

    eventsByStage.set(type, (eventsByStage.get(type) || 0) + 1);
    if (row.session_id) {
      sessionsByStage.get(type)!.add(row.session_id);
    }

    if (row.product_id) {
      if (type === 'product_viewed') {
        productViews.set(row.product_id, (productViews.get(row.product_id) || 0) + 1);
      } else if (type === 'added_to_cart') {
        productAdds.set(row.product_id, (productAdds.get(row.product_id) || 0) + 1);
      }
    }
  }

  const topUniqueSessions = sessionsByStage.get('product_viewed')!.size;

  const stages: FunnelStageMetric[] = FUNNEL_EVENT_TYPES.map((stage, index) => {
    const eventsCount = eventsByStage.get(stage) || 0;
    const uniqueSessions = sessionsByStage.get(stage)!.size;

    let conversionFromPrevious: number | null = null;
    let dropOffFromPrevious: number | null = null;

    if (index > 0) {
      const prevStage = FUNNEL_EVENT_TYPES[index - 1];
      const prevUnique = sessionsByStage.get(prevStage)!.size;
      if (prevUnique > 0) {
        conversionFromPrevious = round1(Math.min(100, (uniqueSessions / prevUnique) * 100));
        dropOffFromPrevious = round1(Math.max(0, 100 - conversionFromPrevious));
      } else {
        conversionFromPrevious = 0;
        dropOffFromPrevious = 0;
      }
    }

    const conversionFromTop =
      topUniqueSessions > 0
        ? round1(Math.min(100, (uniqueSessions / topUniqueSessions) * 100))
        : index === 0
          ? 0
          : 0;

    return {
      stage,
      label: FUNNEL_STAGE_LABELS[stage],
      eventsCount,
      uniqueSessions,
      conversionFromPrevious,
      dropOffFromPrevious,
      conversionFromTop,
    };
  });

  const viewSessions = sessionsByStage.get('product_viewed')!.size;
  const cartSessions = sessionsByStage.get('added_to_cart')!.size;
  const checkoutSessions = sessionsByStage.get('checkout_started')!.size;
  const purchaseSessions = sessionsByStage.get('purchase_completed')!.size;

  // Build top viewed products breakdown
  const topProductIds = Array.from(productViews.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);

  let productNameMap = new Map<string, string>();
  if (topProductIds.length > 0) {
    const { data: products } = await supabase
      .from('products')
      .select('id, name')
      .in('id', topProductIds);

    productNameMap = new Map((products || []).map((p) => [p.id, p.name]));
  }

  const topViewedProducts: FunnelProductBreakdownItem[] = topProductIds.map((productId) => {
    const views = productViews.get(productId) || 0;
    const addToCarts = productAdds.get(productId) || 0;
    return {
      productId,
      productName: productNameMap.get(productId) || 'Product',
      views,
      addToCarts,
      viewToCartRate: views > 0 ? round1(Math.min(100, (addToCarts / views) * 100)) : 0,
    };
  });

  return {
    stages,
    summary: {
      totalProductViews: eventsByStage.get('product_viewed') || 0,
      totalAddToCarts: eventsByStage.get('added_to_cart') || 0,
      totalCheckoutsStarted: eventsByStage.get('checkout_started') || 0,
      totalPaymentsInitiated: eventsByStage.get('payment_initiated') || 0,
      totalPurchasesCompleted: eventsByStage.get('purchase_completed') || 0,
      overallConversionRate:
        viewSessions > 0 ? round1(Math.min(100, (purchaseSessions / viewSessions) * 100)) : 0,
      cartToCheckoutRate:
        cartSessions > 0 ? round1(Math.min(100, (checkoutSessions / cartSessions) * 100)) : 0,
      checkoutToPurchaseRate:
        checkoutSessions > 0
          ? round1(Math.min(100, (purchaseSessions / checkoutSessions) * 100))
          : 0,
    },
    topViewedProducts,
  };
}
