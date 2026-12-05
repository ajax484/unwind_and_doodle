import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '../lib/supabase/types';
import { commitOrderReservations } from './inventory.service';
import { incrementDiscountUsageAtomic } from './discount.service';
import { publishDomainEvent } from './events.service';
import { transitionPaymentStatus } from './payment/payment-state-machine';
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  DOMAIN_EVENT_TYPES,
  DEFAULT_ORGANIZATION_ID,
} from '../lib/constants';
import { sendMetaConversionEvent } from './meta-conversions.service';
import './notification.service';

export interface VerifiedPaymentDetails {
  amount: number;
  currency: string;
  channel?: string;
  paidAt?: string;
  providerReference?: string;
  rawMetadata?: Record<string, unknown>;
}

export interface FulfillSuccessfulPaymentParams {
  supabase: SupabaseClient<Database>;
  orderId: string;
  paymentId: string;
  provider: string;
  reference: string;
  verifiedDetails: VerifiedPaymentDetails;
  source: 'webhook' | 'return_callback' | 'revalidation_cron' | 'manual_admin' | string;
  actorId?: string | null;
  cartSessionId?: string | null;
}

export interface FulfillPaymentResult {
  alreadyProcessed: boolean;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  paymentId: string;
  paymentStatus: string;
}

/**
 * Authoritative, idempotent payment fulfillment orchestrator.
 * Handles the complete post-payment lifecycle:
 * 1. Checks idempotency (bails if payment is already successful)
 * 2. Atomically transitions payment record to successful status & stores gateway metadata
 * 3. Commits physical and virtual inventory reservations
 * 4. Updates manual order payment requests if applicable
 * 5. Atomically increments discount coupon usage count
 * 6. Safely transitions order status (created/pending -> confirmed) without regressing downstream statuses
 * 7. Records status transition history and audit logs
 * 8. Emits payment.completed domain event for email/in-app notifications
 * 9. Converts active cart sessions
 */
export async function fulfillSuccessfulPayment(
  params: FulfillSuccessfulPaymentParams
): Promise<FulfillPaymentResult> {
  const {
    supabase,
    orderId,
    paymentId,
    provider,
    reference,
    verifiedDetails,
    source,
    actorId = null,
    cartSessionId,
  } = params;

  // 1. Fetch current payment and order state
  const [{ data: payment, error: payErr }, { data: order, error: ordErr }] = await Promise.all([
    supabase.from('payments').select('*').eq('id', paymentId).maybeSingle(),
    supabase.from('orders').select('*').eq('id', orderId).maybeSingle(),
  ]);

  if (payErr || !payment) {
    throw new Error(`Payment record not found: ${paymentId}`);
  }
  if (ordErr || !order) {
    throw new Error(`Order record not found: ${orderId}`);
  }

  // Idempotency check: if payment is already successful, do not repeat side-effects
  if (payment.status === PAYMENT_STATUS.SUCCESSFUL) {
    return {
      alreadyProcessed: true,
      orderId: order.id,
      orderNumber: order.order_number,
      orderStatus: order.status,
      paymentId: payment.id,
      paymentStatus: payment.status,
    };
  }

  const effectivePaidAt = verifiedDetails.paidAt || new Date().toISOString();

  // 2. Atomically transition payment status to successful using CAS
  const transitionRes = await transitionPaymentStatus({
    supabase,
    paymentId: payment.id,
    toStatus: PAYMENT_STATUS.SUCCESSFUL,
    expectedCurrentStatus: [PAYMENT_STATUS.PENDING, 'processing', 'created'],
    paidAt: effectivePaidAt,
    metadataUpdates: {
      ...(verifiedDetails.rawMetadata || {}),
      channel: verifiedDetails.channel,
      provider_transaction_ref: verifiedDetails.providerReference || reference,
      verified_via: source,
    },
    reason: `Payment verified via ${provider} (${source})`,
    actorId,
  });

  // If already transitioned by concurrent execution (e.g. webhook vs callback race), bail cleanly
  if (transitionRes.alreadyInTargetStatus) {
    return {
      alreadyProcessed: true,
      orderId: order.id,
      orderNumber: order.order_number,
      orderStatus: order.status,
      paymentId: payment.id,
      paymentStatus: PAYMENT_STATUS.SUCCESSFUL,
    };
  }

  // 3. Commit inventory reservations
  await commitOrderReservations(supabase, order.id);

  // 4. Update manual order payment requests if applicable
  try {
    await supabase
      .from('order_payment_requests')
      .update({
        status: 'paid',
        paid_at: effectivePaidAt,
        updated_at: new Date().toISOString(),
      } as unknown as Database['public']['Tables']['order_payment_requests']['Update'])
      .eq('order_id', order.id);
  } catch {
    // Non-blocking for orders without payment requests
  }

  // 5. Increment coupon discount usage count atomically if discount was applied
  const orderRecord = order as Record<string, unknown>;
  if (orderRecord.discount_id) {
    const orgId = (orderRecord.organization_id as string) || DEFAULT_ORGANIZATION_ID;
    try {
      await incrementDiscountUsageAtomic(supabase, orderRecord.discount_id as string, orgId);
    } catch (discErr) {
      console.warn(`[payment-fulfillment] Failed to increment discount usage:`, discErr);
    }
  }

  // 6. Safe order state transition
  // Only advance created/pending -> confirmed to avoid overwriting downstream statuses (e.g. shipped/received)
  const orderUpdates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  let targetStatus = order.status;
  if (order.status === ORDER_STATUS.CREATED || order.status === ORDER_STATUS.PENDING) {
    orderUpdates.status = ORDER_STATUS.CONFIRMED;
    orderUpdates.confirmed_at = effectivePaidAt;
    targetStatus = ORDER_STATUS.CONFIRMED;
  }
  if ('payment_status' in orderRecord) {
    orderUpdates.payment_status = PAYMENT_STATUS.SUCCESSFUL;
  }

  const { error: updateOrderError } = await supabase
    .from('orders')
    .update(orderUpdates as unknown as Database['public']['Tables']['orders']['Update'])
    .eq('id', order.id);

  if (updateOrderError) {
    throw new Error(`Failed to update order status: ${updateOrderError.message}`);
  }

  // 7. Record status transition history
  await supabase.from('order_status_history').insert({
    order_id: order.id,
    from_status: order.status,
    to_status: targetStatus,
    status: targetStatus,
    note: `Payment confirmed via ${provider} reference ${reference} (${source})`,
  } as Database['public']['Tables']['order_status_history']['Insert']);

  // 8. Record audit log
  const orgId = order.organization_id || DEFAULT_ORGANIZATION_ID;
  const auditPayload = {
    status: PAYMENT_STATUS.SUCCESSFUL,
    operation: 'payment.verified',
    provider,
    amount: payment.amount,
    reference,
    source,
  };
  await supabase.from('audit_logs').insert({
    organization_id: orgId,
    actor_id: actorId,
    action: 'update',
    entity_type: 'payment',
    entity_id: payment.id,
    before_data: { status: payment.status },
    after_data: auditPayload,
    new_values: auditPayload,
  } as Database['public']['Tables']['audit_logs']['Insert']);

  // 9. Fetch customer and order items for domain events and CAPI
  const [{ data: customer }, { data: items }] = await Promise.all([
    order.customer_id
      ? supabase.from('customers').select('*').eq('id', order.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from('order_items').select('*').eq('order_id', order.id),
  ]);

  const customerName = customer
    ? `${customer.first_name || ''} ${customer.last_name || ''}`.trim() || 'Customer'
    : 'Customer';
  const customerEmail = customer?.email || undefined;

  // 10. Emit domain events (payment.completed and order.confirmed)
  await Promise.all([
    publishDomainEvent(supabase, {
      eventType: DOMAIN_EVENT_TYPES.PAYMENT_COMPLETED,
      aggregateType: 'payment',
      aggregateId: payment.id,
      organizationId: orgId,
      payload: {
        paymentId: payment.id,
        orderId: order.id,
        orderNumber: order.order_number,
        provider,
        providerReference: reference,
        amount: payment.amount,
        currency: payment.currency,
        paidAt: effectivePaidAt,
        customerId: order.customer_id,
        customerEmail,
        customerName,
        firstName: customer?.first_name,
        lastName: customer?.last_name,
        total: order.total || payment.amount,
        items: items || [],
      } as unknown as Database['public']['Tables']['domain_events']['Insert']['payload'],
    }),
    publishDomainEvent(supabase, {
      eventType: DOMAIN_EVENT_TYPES.ORDER_CONFIRMED,
      aggregateType: 'order',
      aggregateId: order.id,
      organizationId: orgId,
      payload: {
        orderId: order.id,
        orderNumber: order.order_number,
        organizationId: orgId,
        customerId: order.customer_id,
        customerEmail,
        email: customerEmail,
        firstName: customer?.first_name,
        lastName: customer?.last_name,
        customerName,
        total: order.total || payment.amount,
        orderSource: ((order as Record<string, unknown>).order_source as string) || 'online',
        timestamp: effectivePaidAt,
      } as unknown as Database['public']['Tables']['domain_events']['Insert']['payload'],
    }),
  ]);

  // 11. Mark associated active cart converted
  try {
    if (order.customer_id) {
      await supabase
        .from('carts')
        .update({ status: 'converted', updated_at: new Date().toISOString() })
        .eq('customer_id', order.customer_id)
        .eq('status', 'active');
    }
    if (cartSessionId) {
      await supabase
        .from('carts')
        .update({ status: 'converted', updated_at: new Date().toISOString() })
        .eq('session_id', cartSessionId.trim());
    }
  } catch {
    // Non-blocking conversion tracking
  }

  // 11b. EML-AUTO-2 & EML-AUTO-3: Immediately exit active welcome & abandoned_checkout automations on verified payment
  try {
    const normalizedEmail = customerEmail?.trim().toLowerCase() || null;
    if (order.customer_id || normalizedEmail) {
      const { data: automationsToExit } = await (supabase as any)
        .from('marketing_automations')
        .select('id, type')
        .eq('organization_id', orgId)
        .in('type', ['welcome', 'abandoned_checkout']);

      if (Array.isArray(automationsToExit) && automationsToExit.length > 0) {
        const nowExitIso = new Date().toISOString();
        const welcomeIds = automationsToExit
          .filter((a: { type: string }) => a.type === 'welcome')
          .map((a: { id: string }) => a.id);
        const abandonedIds = automationsToExit
          .filter((a: { type: string }) => a.type === 'abandoned_checkout')
          .map((a: { id: string }) => a.id);

        const cancelActiveForAutomationIds = async (autoIds: string[], skipReason: string) => {
          if (autoIds.length === 0) return;
          let q = (supabase as any)
            .from('marketing_automation_executions')
            .update({
              status: 'skipped',
              skip_reason: skipReason,
              executed_at: nowExitIso,
              updated_at: nowExitIso,
            })
            .eq('organization_id', orgId)
            .in('automation_id', autoIds)
            .in('status', ['pending', 'processing']);

          if (order.customer_id && normalizedEmail) {
            q = q.or(`customer_id.eq.${order.customer_id},customer_email.ilike.${normalizedEmail}`);
          } else if (order.customer_id) {
            q = q.eq('customer_id', order.customer_id);
          } else if (normalizedEmail) {
            q = q.ilike('customer_email', normalizedEmail);
          }

          await q;
        };

        await Promise.all([
          cancelActiveForAutomationIds(abandonedIds, 'order_completed'),
          cancelActiveForAutomationIds(welcomeIds, 'purchased_during_welcome'),
        ]);
      }
    }
  } catch (exitErr) {
    console.warn('[payment-fulfillment.automation_exit_warning]', exitErr);
  }

  // 12. Dispatch Meta Conversions API Purchase event (awaited with 5s timeout so serverless runtimes don't drop it)
  try {
    const shippingAddr = (order.shipping_address as Record<string, unknown>) || {};
    const appBaseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      'https://www.unwindanddoodle.com'
    ).replace(/\/$/, '');

    const capiResult = await sendMetaConversionEvent({
      eventName: 'Purchase',
      eventId: order.order_number, // Matching deduplication event_id with client
      eventSourceUrl: `${appBaseUrl}/order/${encodeURIComponent(order.order_number)}`,
      actionSource: 'website',
      userData: {
        email: customer?.email || (shippingAddr.email as string) || undefined,
        phone: customer?.phone || (shippingAddr.phone as string) || undefined,
        firstName: customer?.first_name || (shippingAddr.first_name as string) || undefined,
        lastName: customer?.last_name || (shippingAddr.last_name as string) || undefined,
        city: (shippingAddr.city as string) || undefined,
        state: (shippingAddr.state as string) || undefined,
        zip: (shippingAddr.postal_code as string) || (shippingAddr.zip as string) || undefined,
        country: 'ng',
        externalId: order.customer_id || order.id || order.order_number,
      },
      customData: {
        currency: payment.currency || 'NGN',
        value: payment.amount,
        order_id: order.order_number,
        content_type: 'product',
        num_items: items?.reduce((sum, item) => sum + (item.quantity || 1), 0) || 1,
        content_ids: items?.map((i) => i.product_id || i.id).filter(Boolean),
        contents: items?.map((i) => ({
          id: i.product_id || i.id,
          quantity: i.quantity,
          item_price: i.unit_price,
          title: i.product_name,
        })),
      },
    });
    if (!capiResult.success) {
      console.warn('[meta-conversions] CAPI purchase dispatch warning:', capiResult.error);
    }
  } catch (capiErr) {
    console.warn('[meta-conversions] Failed to dispatch CAPI purchase event:', capiErr);
  }

  return {
    alreadyProcessed: false,
    orderId: order.id,
    orderNumber: order.order_number,
    orderStatus: targetStatus,
    paymentId: payment.id,
    paymentStatus: PAYMENT_STATUS.SUCCESSFUL,
  };
}
