'use client';

const FUNNEL_SESSION_KEY = 'uandd_funnel_sid';

export type ClientFunnelEventType =
  | 'product_viewed'
  | 'added_to_cart'
  | 'checkout_started';

/**
 * Returns a stable anonymous browser session ID for funnel attribution.
 */
export function getOrCreateFunnelSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = window.localStorage.getItem(FUNNEL_SESSION_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(FUNNEL_SESSION_KEY, generated);
    return generated;
  } catch {
    return `sid_${Date.now()}`;
  }
}

/**
 * Fires a non-blocking first-party funnel event to `/api/analytics/funnel`.
 */
export function trackFunnelEvent(
  eventType: ClientFunnelEventType,
  data?: {
    productId?: string;
    value?: number;
    metadata?: Record<string, unknown>;
  }
): void {
  if (typeof window === 'undefined') return;
  try {
    const sessionId = getOrCreateFunnelSessionId();
    const payload = JSON.stringify({
      eventType,
      sessionId,
      productId: data?.productId,
      value: data?.value,
      metadata: data?.metadata,
    });

    fetch('/api/analytics/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Non-blocking analytics call
    });
  } catch {
    // Non-blocking analytics call
  }
}
