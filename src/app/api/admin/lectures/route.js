import { NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/middleware/adminAuth';
import {
  adminCreateLectureResource,
  adminListLectureResources,
} from '@/features/lectures/lib/lectureService';
import { LECTURE_SETUP_HINT } from '@/features/lectures/lib/lectureSlug';

export async function GET(request) {
  const { isAdmin, error } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const result = await adminListLectureResources({
      category: searchParams.get('category'),
      subject: searchParams.get('subject'),
    });
    return NextResponse.json({
      success: true,
      setupRequired: Boolean(result.setupRequired),
      setupHint: result.setupRequired ? LECTURE_SETUP_HINT : null,
      resources: result.resources || [],
    });
  } catch (err) {
    console.error('admin/lectures GET', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  const { isAdmin, error } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const resource = await adminCreateLectureResource(body);
    return NextResponse.json({ success: true, resource });
  } catch (err) {
    console.error('admin/lectures POST', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to save lecture' },
      { status: 400 }
    );
  }
}
