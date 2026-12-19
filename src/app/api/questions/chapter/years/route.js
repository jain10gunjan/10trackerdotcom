import { NextResponse } from 'next/server';
import { fetchChapterYearsServer } from '@/features/practice/lib/server/chapterQuestions';
import { checkApiRateLimit, rateLimitResponse } from '@/lib/apiRateLimit';
import { sanitizePracticeParam } from '@/features/practice/lib/chapterPracticeUtils';

const CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
  'Content-Type': 'application/json',
};

export async function GET(request) {
  try {
    const ip = request.headers.get('x-forwarded-for') || 'anon';
    const limit = checkApiRateLimit(ip, 'chapter-years', { windowMs: 60_000, max: 120 });
    if (!limit.ok) {
      const r = rateLimitResponse(limit);
      return NextResponse.json(r.body, { status: r.status, headers: r.headers });
    }

    const { searchParams } = new URL(request.url);
    const category = sanitizePracticeParam(searchParams.get('category'));
    const chapter = sanitizePracticeParam(searchParams.get('chapter'));
    const subject = sanitizePracticeParam(searchParams.get('subject'));
    const topic = String(searchParams.get('topic') || '').trim() || null;

    if (!category || !chapter) {
      return NextResponse.json(
        { error: 'Missing required parameters: category and chapter' },
        { status: 400 }
      );
    }

    const result = await fetchChapterYearsServer(category, chapter, subject, topic);
    return NextResponse.json(result, { status: 200, headers: CACHE_HEADERS });
  } catch (error) {
    console.error('Chapter years API error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch years', years: [] },
      { status: 500 }
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
