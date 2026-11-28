import { NextResponse } from 'next/server';
import { requireSessionEmail } from '@/features/credits/lib/requireSession';
import { enrollInPlaylist } from '@/features/og-trackers/lib/enrollmentService';
import { checkApiRateLimit, rateLimitResponse } from '@/lib/apiRateLimit';

export async function POST(request) {
  try {
    const { email, error, status } = await requireSessionEmail();
    if (error) {
      return NextResponse.json({ success: false, error }, { status });
    }

    const limit = checkApiRateLimit(email, 'og-enroll', {
      windowMs: 60_000,
      max: 30,
    });
    if (!limit.ok) {
      const r = rateLimitResponse(limit);
      return NextResponse.json(r.body, { status: r.status, headers: r.headers });
    }

    const body = await request.json().catch(() => ({}));
    const pathId = body.pathId;
    if (!pathId) {
      return NextResponse.json(
        { success: false, error: 'pathId required' },
        { status: 400 }
      );
    }

    const enrollment = await enrollInPlaylist(email, pathId);
    return NextResponse.json({ success: true, enrollment });
  } catch (err) {
    console.error('og-trackers/enroll', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to enroll' },
      { status: 400 }
    );
  }
}
