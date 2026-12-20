import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { normalizeEmail } from '@/lib/normalizeEmail';
import { checkApiRateLimit, rateLimitResponse } from '@/lib/apiRateLimit';
import { parseLeaderboardQuery } from '@/features/leaderboard/lib/leaderboardQuery';
import {
  fetchLeaderboardBoard,
  fetchLeaderboardRank,
} from '@/features/leaderboard/lib/fetchPracticeLeaderboard';

export async function GET(request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
  const limitCheck = checkApiRateLimit(ip, 'practice-leaderboard', {
    windowMs: 60_000,
    max: 90,
  });
  if (!limitCheck.ok) {
    const limited = rateLimitResponse(limitCheck);
    return NextResponse.json(limited.body, {
      status: limited.status,
      headers: limited.headers,
    });
  }

  const parsed = parseLeaderboardQuery(new URL(request.url).searchParams);
  if (parsed.error) {
    return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
  }

  try {
    const board = await fetchLeaderboardBoard(parsed);
    const session = await auth();
    const email = normalizeEmail(session?.user?.email);
    const authId = session?.user?.id || session?.user?.authId || null;

    let yourRank = null;
    if (email || authId) {
      yourRank = await fetchLeaderboardRank({
        board: parsed.board,
        exam: parsed.exam,
        sort: parsed.sort,
        email,
        authId,
      });
      if (yourRank) {
        const pageStart = parsed.offset + 1;
        const pageEnd = parsed.offset + board.entries.length;
        yourRank = {
          ...yourRank,
          outsidePage: yourRank.rank < pageStart || yourRank.rank > pageEnd,
        };
      }
    }

    return NextResponse.json(
      {
        success: true,
        ...board,
        yourRank,
      },
      {
        headers: {
          'Cache-Control': 'private, max-age=15',
        },
      }
    );
  } catch (error) {
    if (error?.code === 'LEADERBOARD_SETUP') {
      return NextResponse.json(
        { success: false, error: 'Leaderboard is not ready yet.' },
        { status: 503 }
      );
    }
    console.error('leaderboard', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load leaderboard' },
      { status: 500 }
    );
  }
}
