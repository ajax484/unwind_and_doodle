/**
 * Meta (Facebook) Pixel Client-Side Utilities
 * Provides safe event tracking helpers with deduplication support (event_id).
 */

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
  }
}

export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim();

type QueuedMetaCall = {
  method: 'track' | 'trackCustom';
  eventName: string;
  params?: Record<string, unknown>;
  eventId?: string;
};

const pendingMetaQueue: QueuedMetaCall[] = [];
const MAX_PENDING_QUEUE_SIZE = 50;

/**
 * Checks whether Meta Pixel is available and initialized on window.
 */
export function isPixelAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.fbq === 'function';
}

function dispatchFbqCall(call: QueuedMetaCall): void {
  if (call.eventId) {
    window.fbq!(call.method, call.eventName, call.params || {}, { eventID: call.eventId });
  } else if (call.params) {
    window.fbq!(call.method, call.eventName, call.params);
  } else {
    window.fbq!(call.method, call.eventName);
  }
}

/**
 * Flushes any events queued before window.fbq finished initializing.
 * Called by <MetaPixel /> once the init script is ready.
 */
export function flushQueuedMetaEvents(): void {
  if (!isPixelAvailable() || pendingMetaQueue.length === 0) return;

  const queued = pendingMetaQueue.splice(0, pendingMetaQueue.length);
  for (const call of queued) {
    try {
      dispatchFbqCall(call);
    } catch (err) {
      console.warn(`[meta-pixel] Failed to flush queued event '${call.eventName}':`, err);
    }
  }
}

function enqueueOrTrack(call: QueuedMetaCall): void {
  if (typeof window === 'undefined') return;

  if (!isPixelAvailable()) {
    if (META_PIXEL_ID && pendingMetaQueue.length < MAX_PENDING_QUEUE_SIZE) {
      pendingMetaQueue.push(call);
    }
    return;
  }

  try {
    dispatchFbqCall(call);
  } catch (err) {
    const label = call.method === 'trackCustom' ? 'custom event' : 'event';
    console.warn(`[meta-pixel] Failed to track ${label} '${call.eventName}':`, err);
  }
}

/**
 * Fires a standard Meta Pixel event.
 */
export function trackMetaEvent(
  eventName: string,
  params?: Record<string, unknown>,
  eventId?: string
): void {
  enqueueOrTrack({ method: 'track', eventName, params, eventId });
}

/**
 * Fires a custom Meta Pixel event.
 */
export function trackMetaCustomEvent(
  eventName: string,
  params?: Record<string, unknown>,
  eventId?: string
): void {
  enqueueOrTrack({ method: 'trackCustom', eventName, params, eventId });
}

/**
 * Tracks a PageView event on the client.
 */
export function trackPageView(eventId?: string): void {
  trackMetaEvent('PageView', undefined, eventId);
}

/**
 * Standard ViewContent Event
 */
export function trackViewContent(
  data: {
    content_name?: string;
    content_ids?: string[];
    content_type?: string;
    value?: number;
    currency?: string;
  },
  eventId?: string
): void {
  trackMetaEvent(
    'ViewContent',
    {
      content_name: data.content_name,
      content_ids: data.content_ids,
      content_type: data.content_type || 'product',
      value: data.value,
      currency: data.currency || 'NGN',
    },
    eventId
  );
}

/**
 * Standard AddToCart Event
 */
export function trackAddToCart(
  data: {
    content_name?: string;
    content_ids?: string[];
    content_type?: string;
    value?: number;
    currency?: string;
  },
  eventId?: string
): void {
  trackMetaEvent(
    'AddToCart',
    {
      content_name: data.content_name,
      content_ids: data.content_ids,
      content_type: data.content_type || 'product',
      value: data.value,
      currency: data.currency || 'NGN',
    },
    eventId
  );
}

/**
 * Standard InitiateCheckout Event
 */
export function trackInitiateCheckout(
  data: {
    num_items?: number;
    value?: number;
    currency?: string;
    content_ids?: string[];
  },
  eventId?: string
): void {
  trackMetaEvent(
    'InitiateCheckout',
    {
      num_items: data.num_items,
      value: data.value,
      currency: data.currency || 'NGN',
      content_ids: data.content_ids,
    },
    eventId
  );
}

/**
 * Standard Purchase Event
 */
export function trackPurchase(
  data: {
    value: number;
    currency?: string;
    content_name?: string;
    content_ids?: string[];
    content_type?: string;
    num_items?: number;
    order_id?: string;
  },
  eventId?: string
): void {
  trackMetaEvent(
    'Purchase',
    {
      value: data.value,
      currency: data.currency || 'NGN',
      content_name: data.content_name,
      content_ids: data.content_ids,
      content_type: data.content_type || 'product',
      num_items: data.num_items,
      order_id: data.order_id,
    },
    eventId
  );
}
