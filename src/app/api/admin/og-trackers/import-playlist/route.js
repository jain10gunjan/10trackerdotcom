import { NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/middleware/adminAuth';
import { adminImportYouTubePlaylist } from '@/features/og-trackers/lib/importPlaylist';

export async function POST(request) {
  const { isAdmin, error } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const result = await adminImportYouTubePlaylist({
      examSlug: body.examSlug,
      subjectSlug: body.subjectSlug,
      playlistUrl: body.playlistUrl,
      creatorName: body.creatorName,
      title: body.title,
      slug: body.slug,
      description: body.description,
      sortOrder: body.sortOrder,
      isActive: body.isActive,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('admin/og-trackers/import-playlist', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Import failed' },
      { status: 400 }
    );
  }
}
