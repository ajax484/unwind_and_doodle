import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMockSupabaseClient } from '@tests/mocks/supabase.mock';
import { setServiceSupabaseClient } from '@/lib/supabase/client';
import {
  extractFirstNameOnly,
  listPublicGallerySubmissions,
  moderateGallerySubmission,
} from '@/services/gallery.service';
import { POST as submitGalleryRoute, GET as listGalleryRoute } from '@/app/api/gallery/route';
import { POST as submitReviewRoute } from '@/app/api/reviews/route';
import { generateOrderAccessToken } from '@/lib/order-token';

describe('Colored by You Gallery (REV-5)', () => {
  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;
  const ORG_ID = 'org-unwind-01';
  const PROD_ID = '11111111-1111-4111-8111-111111111111';
  const CUSTOMER_ID = 'cust-101';
  const ORDER_ID = 'ord-101';
  const ORDER_NUM = 'ORD-GALLERY-101';
  const EMAIL = 'ada@example.com';

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSupabase = createMockSupabaseClient({
      organizations: [{ id: ORG_ID, name: 'Unwind & Doodle', slug: 'unwind-and-doodle' }],
      products: [
        {
          id: PROD_ID,
          name: 'Botanical Calm Coloring Book',
          slug: 'botanical-calm-coloring-book',
          status: 'published',
        },
      ],
      customers: [
        {
          id: CUSTOMER_ID,
          email: EMAIL,
          first_name: 'Ada',
          last_name: 'Okafor',
          user_id: null,
        },
      ],
      orders: [
        {
          id: ORDER_ID,
          order_number: ORDER_NUM,
          customer_id: CUSTOMER_ID,
          email: EMAIL,
          status: 'received',
        },
      ],
      order_items: [
        {
          id: 'oi-1',
          order_id: ORDER_ID,
          product_id: PROD_ID,
          quantity: 1,
        },
      ],
      reviews: [],
      review_images: [],
      colored_gallery_submissions: [],
      audit_logs: [],
    });
    setServiceSupabaseClient(mockSupabase as any);
  });

  it('extracts first name only for privacy', () => {
    expect(extractFirstNameOnly('Ada Okafor')).toBe('Ada');
    expect(extractFirstNameOnly('  Chidi   Nwosu ')).toBe('Chidi');
  });

  it('rejects submissions without mandatory permissionGranted=true', async () => {
    const req = new NextRequest('http://localhost:3000/api/gallery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Ada Okafor',
        caption: 'Sunday coloring',
        productId: PROD_ID,
        imageUrl: 'https://cdn.example.com/page1.jpg',
        permissionGranted: false,
      }),
    });

    const res = await submitGalleryRoute(req);
    expect(res.status).toBe(400);
    expect(((mockSupabase._store as any).colored_gallery_submissions || []).length).toBe(0);
  });

  it('accepts visitor submission as pending, hides until approved, then publishes after admin moderation', async () => {
    const req = new NextRequest('http://localhost:3000/api/gallery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Ada Okafor',
        caption: 'So peaceful!',
        productId: PROD_ID,
        imageUrl: 'https://cdn.example.com/page1.jpg',
        permissionGranted: true,
      }),
    });

    const res = await submitGalleryRoute(req);
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.data.firstName).toBe('Ada');
    expect(json.data.status).toBe('pending');

    // Public gallery should not show pending items
    const beforeApprove = await listPublicGallerySubmissions(mockSupabase as any);
    expect(beforeApprove).toHaveLength(0);

    // Admin approves
    const moderated = await moderateGallerySubmission(mockSupabase as any, {
      organizationId: ORG_ID,
      submissionId: json.data.id,
      action: 'approve',
      actorId: 'admin-1',
    });
    expect(moderated.status).toBe('approved');
    expect(mockSupabase._store.audit_logs.length).toBe(1);

    // Public GET now includes the approved item with product info
    const getRes = await listGalleryRoute(
      new NextRequest('http://localhost:3000/api/gallery')
    );
    const getJson = await getRes.json();
    expect(getRes.status).toBe(200);
    expect(getJson.data.submissions).toHaveLength(1);
    expect(getJson.data.submissions[0]).toMatchObject({
      firstName: 'Ada',
      caption: 'So peaceful!',
      productName: 'Botanical Calm Coloring Book',
      productSlug: 'botanical-calm-coloring-book',
    });
  });

  it('queues pending gallery entries when a customer consents on review photos', async () => {
    const token = generateOrderAccessToken(ORDER_NUM, EMAIL);
    const req = new NextRequest('http://localhost:3000/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: ORDER_ID,
        productId: PROD_ID,
        rating: 5,
        title: 'Love this book!',
        orderAccessToken: token,
        galleryConsent: true,
        images: [
          {
            storagePath: 'colored-by-you/sample.jpg',
            imageUrl: 'https://cdn.example.com/sample.jpg',
            mimeType: 'image/jpeg',
            fileSize: 120000,
          },
        ],
      }),
    });

    const res = await submitReviewRoute(req);
    expect(res.status).toBe(200);

    const galleryRows = (mockSupabase._store as any).colored_gallery_submissions;
    expect(galleryRows).toHaveLength(1);
    expect(galleryRows[0].first_name).toBe('Ada');
    expect(galleryRows[0].source).toBe('review');
    expect(galleryRows[0].status).toBe('pending');
    expect(galleryRows[0].permission_granted).toBe(true);
  });
});
