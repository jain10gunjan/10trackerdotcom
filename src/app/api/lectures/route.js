import { NextResponse } from 'next/server';
import { requireSessionEmail } from '@/features/credits/lib/requireSession';
import { listSubjectLectures } from '@/features/lectures/lib/lectureService';
import { LECTURE_SETUP_HINT } from '@/features/lectures/lib/lectureSlug';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const subject = searchParams.get('subject');
    if (!category || !subject) {
      return NextResponse.json(
        { success: false, error: 'category and subject are required' },
        { status: 400 }
      );
    }

    const session = await requireSessionEmail();
    const email = session.error ? null : session.email;
    const result = await listSubjectLectures({ category, subject, email });

    return NextResponse.json({
      success: true,
      setupRequired: Boolean(result.setupRequired),
      setupHint: result.setupRequired ? LECTURE_SETUP_HINT : null,
      itemKind: result.itemKind,
      items: result.items || {},
    });
  } catch (err) {
    console.error('lectures GET', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to load lectures' },
      { status: 500 }
    );
  }
}
