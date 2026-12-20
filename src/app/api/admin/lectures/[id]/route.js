import { NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/middleware/adminAuth';
import {
  adminDeleteLectureResource,
  adminUpdateLectureResource,
} from '@/features/lectures/lib/lectureService';

export async function PATCH(request, { params }) {
  const { isAdmin, error } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const resource = await adminUpdateLectureResource(id, body);
    return NextResponse.json({ success: true, resource });
  } catch (err) {
    console.error('admin/lectures PATCH', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to update lecture' },
      { status: 400 }
    );
  }
}

export async function DELETE(_request, { params }) {
  const { isAdmin, error } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error }, { status: 403 });
  }

  try {
    const { id } = await params;
    await adminDeleteLectureResource(id);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('admin/lectures DELETE', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to delete lecture' },
      { status: 400 }
    );
  }
}
