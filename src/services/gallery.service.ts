import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '../lib/supabase/types';
import { recordAdminAuditLog } from './auth.service';
import {
  GallerySubmissionItem,
  GallerySubmissionStatus,
  GallerySubmissionSource,
  CreateGallerySubmissionSchema,
  CreateGallerySubmissionInput,
} from '../types/gallery';

/**
 * Strips any surname/extra words so only the customer's first name is stored and displayed.
 */
export function extractFirstNameOnly(rawName: string): string {
  const cleaned = (rawName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Guest';
  return cleaned.split(' ')[0].slice(0, 60);
}

async function resolveDefaultOrganizationId(
  supabase: SupabaseClient<Database>
): Promise<string | null> {
  const { data } = await supabase
    .from('organizations')
    .select('id')
    .limit(1)
    .maybeSingle();
  return data?.id || null;
}

async function enrichSubmissions(
  supabase: SupabaseClient<Database>,
  rows: Database['public']['Tables']['colored_gallery_submissions']['Row'][]
): Promise<GallerySubmissionItem[]> {
  if (!rows || rows.length === 0) return [];

  const productIds = Array.from(
    new Set(rows.map((r) => r.product_id).filter((id): id is string => Boolean(id)))
  );

  let productMap = new Map<string, { name: string; slug: string }>();
  if (productIds.length > 0) {
    const { data: products } = await supabase
      .from('products')
      .select('id, name, slug')
      .in('id', productIds);
    productMap = new Map(
      (products || []).map((p) => [p.id, { name: p.name, slug: p.slug }])
    );
  }

  return rows.map((row) => {
    const prod = row.product_id ? productMap.get(row.product_id) : undefined;
    return {
      id: row.id,
      organizationId: row.organization_id,
      productId: row.product_id,
      productName: prod?.name || null,
      productSlug: prod?.slug || null,
      customerId: row.customer_id,
      reviewId: row.review_id,
      firstName: row.first_name,
      caption: row.caption,
      imageUrl: row.image_url,
      storagePath: row.storage_path,
      permissionGranted: row.permission_granted,
      source: (row.source || 'gallery_form') as GallerySubmissionSource,
      status: (row.status || 'pending') as GallerySubmissionStatus,
      moderationNote: row.moderation_note,
      moderatedAt: row.moderated_at,
      createdAt: row.created_at,
    };
  });
}

/**
 * Lists approved Colored by You submissions for the public storefront.
 */
export async function listPublicGallerySubmissions(
  supabase: SupabaseClient<Database>,
  options?: { productId?: string | null; limit?: number }
): Promise<GallerySubmissionItem[]> {
  const limit = Math.max(1, Math.min(100, options?.limit || 48));

  let query = supabase
    .from('colored_gallery_submissions')
    .select('*')
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (options?.productId) {
    query = query.eq('product_id', options.productId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch gallery submissions: ${error.message}`);
  }

  return enrichSubmissions(supabase, data || []);
}

/**
 * Creates a new visitor/customer Colored by You submission in 'pending' moderation status.
 */
export async function createGallerySubmission(
  supabase: SupabaseClient<Database>,
  rawInput: CreateGallerySubmissionInput,
  options?: {
    organizationId?: string | null;
    customerId?: string | null;
    reviewId?: string | null;
    source?: GallerySubmissionSource;
  }
): Promise<GallerySubmissionItem> {
  const input = CreateGallerySubmissionSchema.parse(rawInput);
  const organizationId =
    options?.organizationId || (await resolveDefaultOrganizationId(supabase));

  if (!organizationId) {
    throw new Error('Store organization not configured');
  }

  const firstName = extractFirstNameOnly(input.firstName);

  const { data, error } = await supabase
    .from('colored_gallery_submissions')
    .insert({
      organization_id: organizationId,
      product_id: input.productId || null,
      customer_id: options?.customerId || null,
      review_id: options?.reviewId || null,
      first_name: firstName,
      caption: input.caption?.trim() || null,
      image_url: input.imageUrl.trim(),
      storage_path: input.storagePath?.trim() || null,
      permission_granted: true,
      source: options?.source || 'gallery_form',
      status: 'pending',
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(
      `Failed to submit gallery entry: ${error?.message || 'Insert failed'}`
    );
  }

  const [enriched] = await enrichSubmissions(supabase, [data]);
  return enriched;
}

/**
 * Creates pending Colored by You gallery entries from consented review images.
 */
export async function createGallerySubmissionsFromReview(
  supabase: SupabaseClient<Database>,
  params: {
    organizationId?: string | null;
    reviewId: string;
    productId: string;
    customerId: string;
    firstName: string;
    caption?: string | null;
    images: Array<{ storagePath: string; imageUrl?: string }>;
  }
): Promise<GallerySubmissionItem[]> {
  if (!params.images || params.images.length === 0) {
    return [];
  }

  const created: GallerySubmissionItem[] = [];
  for (const img of params.images) {
    const url = img.imageUrl || img.storagePath;
    if (!url) continue;
    try {
      const item = await createGallerySubmission(
        supabase,
        {
          firstName: params.firstName,
          caption: params.caption || null,
          productId: params.productId,
          imageUrl: url,
          storagePath: img.storagePath,
          permissionGranted: true,
        },
        {
          organizationId: params.organizationId,
          customerId: params.customerId,
          reviewId: params.reviewId,
          source: 'review',
        }
      );
      created.push(item);
    } catch (err) {
      console.warn('[gallery.from_review_skipped]', err);
    }
  }
  return created;
}

/**
 * Lists all Colored by You submissions for Admin moderation.
 */
export async function listAdminGallerySubmissions(
  supabase: SupabaseClient<Database>,
  params: {
    organizationId: string;
    status?: 'all' | GallerySubmissionStatus;
    search?: string;
  }
): Promise<{
  submissions: GallerySubmissionItem[];
  summary: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  };
}> {
  const { data, error } = await supabase
    .from('colored_gallery_submissions')
    .select('*')
    .eq('organization_id', params.organizationId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to list gallery submissions: ${error.message}`);
  }

  const allEnriched = await enrichSubmissions(supabase, data || []);

  const summary = {
    total: allEnriched.length,
    pending: allEnriched.filter((s) => s.status === 'pending').length,
    approved: allEnriched.filter((s) => s.status === 'approved').length,
    rejected: allEnriched.filter((s) => s.status === 'rejected').length,
  };

  let filtered = allEnriched;
  if (params.status && params.status !== 'all') {
    filtered = filtered.filter((s) => s.status === params.status);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (s) =>
        s.firstName.toLowerCase().includes(q) ||
        (s.caption && s.caption.toLowerCase().includes(q)) ||
        (s.productName && s.productName.toLowerCase().includes(q))
    );
  }

  return { submissions: filtered, summary };
}

/**
 * Approves or rejects a Colored by You submission with audit logging.
 */
export async function moderateGallerySubmission(
  supabase: SupabaseClient<Database>,
  params: {
    organizationId: string;
    submissionId: string;
    action: 'approve' | 'reject';
    note?: string | null;
    actorId: string;
  }
): Promise<GallerySubmissionItem> {
  const { data: existing, error: fetchErr } = await supabase
    .from('colored_gallery_submissions')
    .select('*')
    .eq('id', params.submissionId)
    .eq('organization_id', params.organizationId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new Error('Gallery submission not found');
  }

  const nextStatus: GallerySubmissionStatus =
    params.action === 'approve' ? 'approved' : 'rejected';
  const now = new Date().toISOString();

  const { data: updated, error: updateErr } = await supabase
    .from('colored_gallery_submissions')
    .update({
      status: nextStatus,
      moderation_note: params.note?.trim() || null,
      moderated_by: params.actorId,
      moderated_at: now,
      updated_at: now,
    })
    .eq('id', params.submissionId)
    .select('*')
    .single();

  if (updateErr || !updated) {
    throw new Error(
      `Failed to moderate submission: ${updateErr?.message || 'Update failed'}`
    );
  }

  await recordAdminAuditLog(supabase, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: 'status_change',
    entityType: 'colored_gallery_submission',
    entityId: params.submissionId,
    beforeData: { status: existing.status },
    afterData: {
      status: nextStatus,
      note: params.note?.trim() || null,
      firstName: existing.first_name,
    },
  });

  const [enriched] = await enrichSubmissions(supabase, [updated]);
  return enriched;
}

/**
 * Deletes a Colored by You submission with audit logging.
 */
export async function deleteGallerySubmission(
  supabase: SupabaseClient<Database>,
  params: {
    organizationId: string;
    submissionId: string;
    actorId: string;
  }
): Promise<{ success: boolean }> {
  const { data: existing, error: fetchErr } = await supabase
    .from('colored_gallery_submissions')
    .select('id, first_name, status, image_url')
    .eq('id', params.submissionId)
    .eq('organization_id', params.organizationId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new Error('Gallery submission not found');
  }

  const { error: deleteErr } = await supabase
    .from('colored_gallery_submissions')
    .delete()
    .eq('id', params.submissionId);

  if (deleteErr) {
    throw new Error(`Failed to delete submission: ${deleteErr.message}`);
  }

  await recordAdminAuditLog(supabase, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: 'delete',
    entityType: 'colored_gallery_submission',
    entityId: params.submissionId,
    beforeData: {
      firstName: existing.first_name,
      status: existing.status,
    },
  });

  return { success: true };
}
