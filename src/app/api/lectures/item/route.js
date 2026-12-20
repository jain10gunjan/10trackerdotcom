import { NextResponse } from 'next/server';
import { requireSessionEmail } from '@/features/credits/lib/requireSession';
import { getLectureItem } from '@/features/lectures/lib/lectureService';
import { LECTURE_SETUP_HINT } from '@/features/lectures/lib/lectureSlug';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const subject = searchParams.get('subject');
    const itemSlug = searchParams.get('itemSlug');
    const itemKind = searchParams.get('itemKind');
    if (!category || !subject || !itemSlug) {
      return NextResponse.json(
        { success: false, error: 'category, subject, and itemSlug are required' },
        { status: 400 }
      );
    }

    const session = await requireSessionEmail();
    const email = session.error ? null : session.email;
    const result = await getLectureItem({
      category,
      subject,
      itemKind,
      itemSlug,
      email,
    });

    return NextResponse.json({
      success: true,
      setupRequired: Boolean(result.setupRequired),
      setupHint: result.setupRequired ? LECTURE_SETUP_HINT : null,
      item: result.item,
    });
  } catch (err) {
    console.error('lectures/item GET', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to load lecture' },
      { status: 500 }
    );
  }
}
