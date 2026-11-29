import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServiceSupabaseClient } from '@/lib/supabase/client';
import { getAuthenticatedCustomer } from '@/lib/auth-helpers';
import { recordFunnelEvent } from '@/services/funnel.service';

const ClientFunnelEventSchema = z.object({
  eventType: z.enum(['product_viewed', 'added_to_cart', 'checkout_started']),
  sessionId: z.string().trim().min(3).max(128),
  productId: z.string().uuid().optional().nullable(),
  value: z.number().nonnegative().optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ClientFunnelEventSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Invalid funnel event payload' },
        { status: 400 }
      );
    }

    const supabase = getServiceSupabaseClient();
    const customerCtx = await getAuthenticatedCustomer(req).catch(() => null);

    await recordFunnelEvent(supabase, {
      sessionId: parsed.data.sessionId,
      customerId: customerCtx?.customer?.id || null,
      eventType: parsed.data.eventType,
      productId: parsed.data.productId || null,
      value: parsed.data.value ?? null,
      metadata: parsed.data.metadata || {},
    });

    return NextResponse.json({ success: true }, { status: 202 });
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}
