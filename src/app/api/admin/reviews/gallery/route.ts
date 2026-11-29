import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/auth-helpers';
import { getServiceSupabaseClient } from '@/lib/supabase/client';
import { listAdminGallerySubmissions } from '@/services/gallery.service';
import { GallerySubmissionStatus } from '@/types/gallery';

export async function GET(req: NextRequest) {
  try {
    const adminContext = await getAuthenticatedAdmin(req);
    const { searchParams } = new URL(req.url);
    const status = (searchParams.get('status') || 'all') as 'all' | GallerySubmissionStatus;
    const search = searchParams.get('search') || undefined;

    const supabase = getServiceSupabaseClient();
    const result = await listAdminGallerySubmissions(supabase, {
      organizationId: adminContext.organization.id,
      status,
      search,
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load gallery submissions';
    const isForbidden = msg.includes('Forbidden') || msg.includes('Insufficient privileges');
    const isUnauth = msg.includes('Authentication required') || msg.includes('session');
    return NextResponse.json(
      { success: false, error: msg },
      { status: isUnauth ? 401 : isForbidden ? 403 : 500 }
    );
  }
}
