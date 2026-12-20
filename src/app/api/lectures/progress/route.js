import { NextResponse } from 'next/server';
import { requireSessionEmail } from '@/features/credits/lib/requireSession';
import { upsertLectureProgress } from '@/features/lectures/lib/lectureService';
import { checkApiRateLimit, rateLimitResponse } from '@/lib/apiRateLimit';

export async function POST(request) {
  try {
    const { email, error, status } = await requireSessionEmail();
    if (error) {
      return NextResponse.json({ success: false, error }, { status });
    }

    const limit = checkApiRateLimit(email, 'lecture-progress', {
      windowMs: 60_000,
      max: 120,
    });
    if (!limit.ok) {
      const r = rateLimitResponse(limit);
      return NextResponse.json(r.body, { status: r.status, headers: r.headers });
    }

    const body = await request.json().catch(() => ({}));
    const resourceId = body.resourceId;
    if (!resourceId) {
      return NextResponse.json(
        { success: false, error: 'resourceId required' },
        { status: 400 }
      );
    }

    const row = await upsertLectureProgress(email, {
      resourceId,
      percentWatched: body.percentWatched,
      resumeSeconds: body.resumeSeconds ?? body.positionSeconds ?? null,
      status: body.status,
    });

    return NextResponse.json({ success: true, progress: row });
  } catch (err) {
    console.error('lectures/progress', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to save progress' },
      { status: 400 }
    );
  }
}
