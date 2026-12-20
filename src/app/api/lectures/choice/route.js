import { NextResponse } from 'next/server';
import { requireSessionEmail } from '@/features/credits/lib/requireSession';
import { setLectureChoice } from '@/features/lectures/lib/lectureService';
import { checkApiRateLimit, rateLimitResponse } from '@/lib/apiRateLimit';

export async function POST(request) {
  try {
    const { email, error, status } = await requireSessionEmail();
    if (error) {
      return NextResponse.json({ success: false, error }, { status });
    }

    const limit = checkApiRateLimit(email, 'lecture-choice', {
      windowMs: 60_000,
      max: 40,
    });
    if (!limit.ok) {
      const r = rateLimitResponse(limit);
      return NextResponse.json(r.body, { status: r.status, headers: r.headers });
    }

    const body = await request.json().catch(() => ({}));
    const choice = await setLectureChoice(email, {
      category: body.category,
      subject: body.subject,
      itemKind: body.itemKind,
      itemSlug: body.itemSlug,
      resourceId: body.resourceId,
    });

    return NextResponse.json({ success: true, choice });
  } catch (err) {
    console.error('lectures/choice', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to save lecture choice' },
      { status: 400 }
    );
  }
}
