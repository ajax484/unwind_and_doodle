import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getServiceSupabaseClient } from '@/lib/supabase/client';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/jpg']);
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'Image file is required' },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIMES.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { success: false, error: 'Only JPEG, PNG, and WebP images are supported' },
        { status: 400 }
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Image must be 5MB or smaller' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const ext = file.type.includes('png')
      ? 'png'
      : file.type.includes('webp')
        ? 'webp'
        : 'jpg';
    const storagePath = `colored-by-you/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;

    const supabase = getServiceSupabaseClient();
    const { error: uploadErr } = await supabase.storage
      .from('gallery')
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { success: false, error: `Upload failed: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = supabase.storage
      .from('gallery')
      .getPublicUrl(storagePath);

    return NextResponse.json({
      success: true,
      data: {
        imageUrl: publicUrlData.publicUrl,
        storagePath,
        mimeType: file.type,
        fileSize: file.size,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to upload image';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
