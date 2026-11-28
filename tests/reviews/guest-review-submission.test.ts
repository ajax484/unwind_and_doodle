import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMockSupabaseClient } from '@tests/mocks/supabase.mock';
import { setServiceSupabaseClient } from '@/lib/supabase/client';
import { generateOrderAccessToken } from '@/lib/order-token';
import { POST as submitReviewRoute } from '@/app/api/reviews/route';

describe('Guest Verified Review Submission (POST /api/reviews)', () => {
  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;

  const CUSTOMER_ID = 'cust-guest-100';
  const GUEST_EMAIL = 'guest.buyer@example.com';
  const ORDER_RECEIVED_ID = 'ord-received-100';
  const ORDER_RECEIVED_NUM = 'ORD-GUEST-100';
  const ORDER_SHIPPED_ID = 'ord-shipped-200';
  const ORDER_SHIPPED_NUM = 'ORD-GUEST-200';
  const PRODUCT_ID = 'prod-book-01';

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSupabase = createMockSupabaseClient({
      customers: [
        {
          id: CUSTOMER_ID,
          email: GUEST_EMAIL,
          first_name: 'Chidi',
          last_name: 'Guest',
          user_id: null,
        },
      ],
      orders: [
        {
          id: ORDER_RECEIVED_ID,
          order_number: ORDER_RECEIVED_NUM,
          customer_id: CUSTOMER_ID,
          email: GUEST_EMAIL,
          status: 'received',
        },
        {
          id: ORDER_SHIPPED_ID,
          order_number: ORDER_SHIPPED_NUM,
          customer_id: CUSTOMER_ID,
          email: GUEST_EMAIL,
          status: 'shipped',
        },
      ],
      order_items: [
        {
          id: 'oi-1',
          order_id: ORDER_RECEIVED_ID,
          product_id: PRODUCT_ID,
          quantity: 1,
        },
        {
          id: 'oi-2',
          order_id: ORDER_SHIPPED_ID,
          product_id: PRODUCT_ID,
          quantity: 1,
        },
      ],
      reviews: [],
      review_images: [],
    });
    setServiceSupabaseClient(mockSupabase as any);
  });

  it('allows an unauthenticated guest with a valid orderAccessToken to submit a review for a received order', async () => {
    const token = generateOrderAccessToken(ORDER_RECEIVED_NUM, GUEST_EMAIL);
    const req = new NextRequest('http://localhost:3000/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: ORDER_RECEIVED_ID,
        productId: PRODUCT_ID,
        rating: 5,
        title: 'So relaxing!',
        body: 'Loved every page of this book.',
        orderAccessToken: token,
      }),
    });

    const res = await submitReviewRoute(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.rating).toBe(5);
    expect(json.data.status).toBe('pending');
    expect(mockSupabase._store.reviews.length).toBe(1);
    expect(mockSupabase._store.reviews[0].customer_id).toBe(CUSTOMER_ID);
  });

  it('rejects duplicate guest reviews for the same order item', async () => {
    const token = generateOrderAccessToken(ORDER_RECEIVED_NUM, GUEST_EMAIL);
    const makeReq = () =>
      new NextRequest('http://localhost:3000/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: ORDER_RECEIVED_ID,
          productId: PRODUCT_ID,
          rating: 4,
          orderAccessToken: token,
        }),
      });

    const first = await submitReviewRoute(makeReq());
    expect(first.status).toBe(200);

    const second = await submitReviewRoute(makeReq());
    const secondJson = await second.json();
    expect(second.status).toBe(400);
    expect(secondJson.error).toContain('already been submitted');
  });

  it('rejects guest review with an invalid or wrong-order token', async () => {
    const wrongOrderToken = generateOrderAccessToken(ORDER_SHIPPED_NUM, GUEST_EMAIL);
    const req = new NextRequest('http://localhost:3000/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: ORDER_RECEIVED_ID,
        productId: PRODUCT_ID,
        rating: 5,
        orderAccessToken: wrongOrderToken,
      }),
    });

    const res = await submitReviewRoute(req);
    expect(res.status).toBe(401);
  });

  it('rejects guest review when order is not yet received', async () => {
    const token = generateOrderAccessToken(ORDER_SHIPPED_NUM, GUEST_EMAIL);
    const req = new NextRequest('http://localhost:3000/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: ORDER_SHIPPED_ID,
        productId: PRODUCT_ID,
        rating: 5,
        orderAccessToken: token,
      }),
    });

    const res = await submitReviewRoute(req);
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.error).toContain('received');
  });

  it('rejects unauthenticated review submission when no token is provided', async () => {
    const req = new NextRequest('http://localhost:3000/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: ORDER_RECEIVED_ID,
        productId: PRODUCT_ID,
        rating: 5,
      }),
    });

    const res = await submitReviewRoute(req);
    expect(res.status).toBe(401);
  });
});
