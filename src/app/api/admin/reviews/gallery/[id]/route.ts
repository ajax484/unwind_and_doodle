import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/auth-helpers';
import { getServiceSupabaseClient } from '@/lib/supabase/client';
import {
  moderateGallerySubmission,
  deleteGallerySubmission,
} from '@/services/gallery.service';
import { ModerateGallerySubmissionSchema } from '@/types/gallery';
import { revalidateStorefrontGallery } from '@/lib/cache-revalidation';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminContext = await getAuthenticatedAdmin(req);
    const { id } = await params;
    const body = await req.json();

    const parsed = ModerateGallerySubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || 'Invalid moderation action',
        },
        { status: 400 }
      );
    }

    const supabase = getServiceSupabaseClient();
    const updated = await moderateGallerySubmission(supabase, {
      organizationId: adminContext.organization.id,
      submissionId: id,
      action: parsed.data.action,
      note: parsed.data.note,
      actorId: adminContext.user.id,
    });

    revalidateStorefrontGallery();

    return NextResponse.json({
      success: true,
      data: updated,
      message:
        parsed.data.action === 'approve'
          ? 'Submission approved and published to gallery'
          : 'Submission rejected',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to moderate submission';
    const isForbidden = msg.includes('Forbidden') || msg.includes('Insufficient privileges');
    const isUnauth = msg.includes('Authentication required') || msg.includes('session');
    const isNotFound = msg.includes('not found');
    return NextResponse.json(
      { success: false, error: msg },
      { status: isUnauth ? 401 : isForbidden ? 403 : isNotFound ? 404 : 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminContext = await getAuthenticatedAdmin(req);
    const { id } = await params;

    const supabase = getServiceSupabaseClient();
    await deleteGallerySubmission(supabase, {
      organizationId: adminContext.organization.id,
      submissionId: id,
      actorId: adminContext.user.id,
    });

    revalidateStorefrontGallery();

    return NextResponse.json({
      success: true,
      message: 'Submission deleted',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete submission';
    const isForbidden = msg.includes('Forbidden') || msg.includes('Insufficient privileges');
    const isUnauth = msg.includes('Authentication required') || msg.includes('session');
    const isNotFound = msg.includes('not found');
    return NextResponse.json(
      { success: false, error: msg },
      { status: isUnauth ? 401 : isForbidden ? 403 : isNotFound ? 404 : 500 }
    );
  }
}
