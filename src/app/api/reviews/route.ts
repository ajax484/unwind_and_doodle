import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedCustomer } from '@/lib/auth-helpers';
import { getServiceSupabaseClient } from '@/lib/supabase/client';
import { verifyOrderAccessToken } from '@/lib/order-token';
import { submitReview, getProductReviews, getCustomerReviews, getStoreReviews } from '@/services/review.service';
import { createGallerySubmissionsFromReview } from '@/services/gallery.service';
import { z } from 'zod';

const SubmitReviewSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  productId: z.string().min(1, 'Product ID is required'),
  rating: z.number().int().min(1).max(5),
  title: z.string().max(150).optional().nullable(),
  body: z.string().max(2000).optional().nullable(),
  orderAccessToken: z.string().min(1).optional().nullable(),
  galleryConsent: z.boolean().optional().default(false),
  images: z
    .array(
      z.object({
        storagePath: z.string().min(1),
        imageUrl: z.string().optional(),
        fileSize: z.number().optional(),
        mimeType: z.string().optional(),
      })
    )
    .max(5)
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SubmitReviewSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Invalid review submission' },
        { status: 400 }
      );
    }

    const supabase = getServiceSupabaseClient();
    const authContext = await getAuthenticatedCustomer(req);

    let resolvedCustomerId: string | null = authContext?.customer?.id || null;

    // Allow verified guest buyers to submit reviews using their signed order access token
    if (!resolvedCustomerId) {
      const orderToken =
        parsed.data.orderAccessToken?.trim() ||
        req.headers.get('x-order-token')?.trim() ||
        null;

      if (orderToken) {
        const { data: orderRow } = await supabase
          .from('orders')
          .select('id, order_number, customer_id, email')
          .eq('id', parsed.data.orderId)
          .maybeSingle();

        if (orderRow && orderRow.customer_id) {
          let customerEmail = orderRow.email || '';
          if (!customerEmail) {
            const { data: custRow } = await supabase
              .from('customers')
              .select('email')
              .eq('id', orderRow.customer_id)
              .maybeSingle();
            customerEmail = custRow?.email || '';
          }

          const verification = verifyOrderAccessToken(
            orderToken,
            orderRow.order_number,
            customerEmail || undefined
          );

          if (verification.valid) {
            resolvedCustomerId = orderRow.customer_id;
          }
        }
      }
    }

    if (!resolvedCustomerId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized: Please sign in or use your verified order link to leave a review',
        },
        { status: 401 }
      );
    }

    const review = await submitReview(
      supabase,
      resolvedCustomerId,
      parsed.data
    );

    // If customer consented to sharing review photos in the Colored by You gallery, queue pending submissions
    if (parsed.data.galleryConsent && parsed.data.images && parsed.data.images.length > 0) {
      try {
        await supabase
          .from('reviews')
          .update({ gallery_consent: true } as any)
          .eq('id', review.id);

        const { data: customerRow } = await supabase
          .from('customers')
          .select('first_name')
          .eq('id', resolvedCustomerId)
          .maybeSingle();

        await createGallerySubmissionsFromReview(supabase, {
          reviewId: review.id,
          productId: parsed.data.productId,
          customerId: resolvedCustomerId,
          firstName: customerRow?.first_name || 'Customer',
          caption: parsed.data.title || parsed.data.body || null,
          images: parsed.data.images,
        });
      } catch (galleryErr) {
        console.warn('[reviews.gallery_consent_queue_failed]', galleryErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: review,
      message: 'Thank you! Your review has been submitted for moderation.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to submit review';
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    const myReviews = searchParams.get('mine') === 'true';

    const supabase = getServiceSupabaseClient();

    if (myReviews) {
      const authContext = await getAuthenticatedCustomer(req);
      if (!authContext) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized' },
          { status: 401 }
        );
      }
      const reviews = await getCustomerReviews(supabase, authContext.customer.id);
      return NextResponse.json({ success: true, data: reviews });
    }

    if (productId) {
      const reviews = await getProductReviews(supabase, productId);
      return NextResponse.json({ success: true, data: reviews });
    }

    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!, 10) : 6;
    const reviews = await getStoreReviews(supabase, limit);
    return NextResponse.json({ success: true, data: reviews });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch reviews';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
