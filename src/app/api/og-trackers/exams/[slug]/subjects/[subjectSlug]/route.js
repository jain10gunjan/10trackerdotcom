import { NextResponse } from 'next/server';
import { requireSessionEmail } from '@/features/credits/lib/requireSession';
import { getSubjectPlaylists } from '@/features/og-trackers/lib/enrollmentService';
import { OG_TRACKERS_SETUP_HINT } from '@/features/og-trackers/lib/ogTrackerService';

export async function GET(_req, { params }) {
  try {
    const session = await requireSessionEmail();
    const email = session.error ? null : session.email;
    const { slug, subjectSlug } = await params;

    const result = await getSubjectPlaylists(slug, subjectSlug, email);

    if (result.setupRequired) {
      return NextResponse.json({
        success: true,
        setupRequired: true,
        setupHint: OG_TRACKERS_SETUP_HINT,
        exam: null,
        subject: null,
        playlists: [],
      });
    }

    if (!result.exam) {
      return NextResponse.json(
        { success: false, error: 'Exam not found' },
        { status: 404 }
      );
    }
    if (!result.subject) {
      return NextResponse.json(
        { success: false, error: 'Subject not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      exam: result.exam,
      subject: result.subject,
      playlists: result.playlists,
      activePathId: result.activePathId,
      setupRequired: false,
    });
  } catch (err) {
    console.error('og-trackers subject GET', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to load subject' },
      { status: 500 }
    );
  }
}
