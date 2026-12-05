import { NextRequest, NextResponse } from 'next/server';
import { sendMetaConversionEvent, SendMetaEventParams } from '@/services/meta-conversions.service';

const ALLOWED_CLIENT_EVENTS = new Set([
  'PageView',
  'ViewContent',
  'AddToCart',
  'InitiateCheckout',
  'Search',
  'Lead',
  'CompleteRegistration',
]);

function isSameOriginRequest(req: NextRequest): boolean {
  const host = req.headers.get('host');
  if (!host) return false;

  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');

  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  return false;
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as Partial<SendMetaEventParams>;

    if (!body.eventName || !ALLOWED_CLIENT_EVENTS.has(body.eventName)) {
      return NextResponse.json(
        { success: false, error: 'Invalid or disallowed eventName' },
        { status: 400 }
      );
    }

    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      undefined;
    const userAgent = req.headers.get('user-agent') || undefined;

    const fbp = req.cookies.get('_fbp')?.value;
    const fbc = req.cookies.get('_fbc')?.value;

    const userData = {
      ...body.userData,
      clientIpAddress: ip || body.userData?.clientIpAddress,
      clientUserAgent: userAgent || body.userData?.clientUserAgent,
      fbp: fbp || body.userData?.fbp,
      fbc: fbc || body.userData?.fbc,
    };

    const result = await sendMetaConversionEvent({
      eventName: body.eventName,
      eventId: body.eventId,
      eventTime: body.eventTime,
      eventSourceUrl: body.eventSourceUrl || req.headers.get('referer') || undefined,
      userData,
      customData: body.customData,
      actionSource: body.actionSource || 'website',
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
