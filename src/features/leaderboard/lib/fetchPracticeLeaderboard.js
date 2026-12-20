import { getSupabaseServer, isValidServiceRoleKey } from '@/lib/supabaseServer';
import { getOrSetCached } from '@/lib/cache/serverTtlCache';
import { fetchExamCatalog } from '@/features/exams/lib/fetchExamCatalog';
import { formatExamSlug } from '@/lib/platformExams';
import { snapshotArea } from '@/features/leaderboard/lib/leaderboardQuery';

const BOARD_CACHE_TTL_MS = 45_000;
const BOARD_CACHE_MAX_ENTRIES = 512;
export const LEADERBOARD_SETUP_HINT =
  'Run supabase/migrations/setup_practice_leaderboard.sql and setup_leaderboard_pages_and_mocks.sql on the app database.';

function isMissingLeaderboardRpc(error) {
  const code = error?.code || '';
  const message = String(error?.message || '');
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    /practice_leaderboard_/i.test(message) ||
    /mock_leaderboard_/i.test(message) ||
    /refresh_practice_leaderboard_snapshot/i.test(message) ||
    /refresh_mock_leaderboard_snapshot/i.test(message)
  );
}

function asInt(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function asNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function publicPracticeEntry(row) {
  return {
    rank: asInt(row?.rank),
    displayName: String(row?.displayName || 'Student').trim() || 'Student',
    avatarUrl: row?.avatarUrl || null,
    attempted: asInt(row?.attempted),
    correct: asInt(row?.correct),
    accuracy: asNumber(row?.accuracy),
  };
}

function publicMockEntry(row) {
  return {
    rank: asInt(row?.rank),
    displayName: String(row?.displayName || 'Student').trim() || 'Student',
    avatarUrl: row?.avatarUrl || null,
    testsCompleted: asInt(row?.testsCompleted),
    avgScore: asNumber(row?.avgScore),
    bestScore: asNumber(row?.bestScore),
  };
}

function getLeaderboardClient() {
  if (!isValidServiceRoleKey()) {
    const err = new Error('Leaderboard requires the service role key');
    err.code = 'LEADERBOARD_UNAVAILABLE';
    throw err;
  }
  return getSupabaseServer(true);
}

async function examOptions(slugs) {
  const catalog = await fetchExamCatalog({ activeOnly: false });
  const nameBySlug = new Map(
    (catalog || []).map((examRow) => [String(examRow.slug || '').toLowerCase(), examRow.name])
  );

  return (Array.isArray(slugs) ? slugs : [])
    .map((slug) => String(slug || '').trim().toLowerCase())
    .filter(Boolean)
    .map((slug) => ({
      slug,
      name: nameBySlug.get(slug) || formatExamSlug(slug),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function callRpc(supabase, name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

async function loadBoard(query) {
  const supabase = getLeaderboardClient();
  const isMocks = query.board === 'mocks';
  const rpcName = isMocks ? 'mock_leaderboard_board' : 'practice_leaderboard_board';
  const refreshName = isMocks
    ? 'refresh_mock_leaderboard_snapshot'
    : 'refresh_practice_leaderboard_snapshot';
  const args = {
    p_area: snapshotArea(query.exam),
    p_sort: query.sort,
    p_limit: query.pageSize,
    p_offset: query.offset,
  };

  let payload = await callRpc(supabase, rpcName, args);
  if (!payload?.ready) {
    const refreshed = await supabase.rpc(refreshName);
    if (refreshed.error) throw refreshed.error;
    payload = await callRpc(supabase, rpcName, args);
  }

  const total = asInt(payload?.total);
  const pageSize = query.pageSize;
  const pageCount = Math.max(1, Math.ceil(total / pageSize) || 1);

  return {
    board: query.board,
    exam: query.exam,
    sort: query.sort,
    page: query.page,
    pageSize,
    pageCount,
    total,
    minAttempted: isMocks ? 0 : asInt(payload?.minAttempted) || (query.sort === 'accuracy' ? 10 : 1),
    entries: (Array.isArray(payload?.entries) ? payload.entries : []).map(
      isMocks ? publicMockEntry : publicPracticeEntry
    ),
    totals: isMocks
      ? {
          students: asInt(payload?.totals?.students),
          testsCompleted: asInt(payload?.totals?.testsCompleted),
          avgScore: asNumber(payload?.totals?.avgScore),
        }
      : {
          students: asInt(payload?.totals?.students),
          attempted: asInt(payload?.totals?.attempted),
          correct: asInt(payload?.totals?.correct),
        },
    exams: await examOptions(payload?.exams),
  };
}

export async function fetchLeaderboardBoard(query) {
  const cacheKey = `lb:${query.board}:${query.exam}:${query.sort}:${query.page}:${query.pageSize}`;
  try {
    return await getOrSetCached(cacheKey, BOARD_CACHE_TTL_MS, () => loadBoard(query), {
      maxEntries: BOARD_CACHE_MAX_ENTRIES,
    });
  } catch (error) {
    if (isMissingLeaderboardRpc(error) || error?.code === 'LEADERBOARD_UNAVAILABLE') {
      const wrapped = new Error(LEADERBOARD_SETUP_HINT);
      wrapped.code = 'LEADERBOARD_SETUP';
      wrapped.cause = error;
      throw wrapped;
    }
    throw error;
  }
}

export async function fetchLeaderboardRank({ board, exam, sort, email, authId }) {
  const studentKey = String(email || '')
    .trim()
    .toLowerCase();
  const altKey = String(authId || '').trim();
  if (!studentKey && !altKey) return null;

  const supabase = getLeaderboardClient();
  const isMocks = board === 'mocks';

  try {
    if (isMocks) {
      const { data, error } = await supabase.rpc('mock_leaderboard_rank', {
        p_area: snapshotArea(exam),
        p_sort: sort,
        p_student_key: studentKey || null,
      });
      if (error) throw error;
      return data ? publicMockEntry(data) : null;
    }

    const { data, error } = await supabase.rpc('practice_leaderboard_rank', {
      p_area: snapshotArea(exam),
      p_sort: sort,
      p_student_key: studentKey || null,
      p_student_key_alt: altKey || null,
    });
    if (error) throw error;
    return data ? publicPracticeEntry(data) : null;
  } catch (error) {
    if (isMissingLeaderboardRpc(error)) {
      const wrapped = new Error(LEADERBOARD_SETUP_HINT);
      wrapped.code = 'LEADERBOARD_SETUP';
      throw wrapped;
    }
    throw error;
  }
}
