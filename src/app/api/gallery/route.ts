import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabaseClient } from '@/lib/supabase/client';
import { getAuthenticatedCustomer } from '@/lib/auth-helpers';
import {
  listPublicGallerySubmissions,
  createGallerySubmission,
} from '@/services/gallery.service';
import { CreateGallerySubmissionSchema } from '@/types/gallery';

export async function GET(req: NextRequest) {
  try {
    const supabase = getServiceSupabaseClient();
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    const limitParam = searchParams.get('limit');
    const includeProducts = searchParams.get('includeProducts') === 'true';

    const submissions = await listPublicGallerySubmissions(supabase, {
      productId,
      limit: limitParam ? parseInt(limitParam, 10) : 48,
    });

    let products: Array<{ id: string; name: string; slug: string }> | undefined;
    if (includeProducts) {
      const { data: prodRows } = await supabase
        .from('products')
        .select('id, name, slug')
        .eq('status', 'published')
        .order('display_order', { ascending: true });
      products = prodRows || [];
    }

    return NextResponse.json({
      success: true,
      data: {
        submissions,
        ...(products ? { products } : {}),
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load gallery';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateGallerySubmissionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || 'Invalid gallery submission',
        },
        { status: 400 }
      );
    }

    const supabase = getServiceSupabaseClient();
    const customerCtx = await getAuthenticatedCustomer(req).catch(() => null);

    const submission = await createGallerySubmission(supabase, parsed.data, {
      customerId: customerCtx?.customer?.id || null,
      source: 'gallery_form',
    });

    return NextResponse.json(
      {
        success: true,
        data: submission,
        message: 'Thank you! Your artwork has been submitted for review.',
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to submit artwork';
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
