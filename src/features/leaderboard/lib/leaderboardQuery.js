const EXAM_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const LEADERBOARD_BOARDS = [
  { id: 'practice', label: 'Practice' },
  { id: 'mocks', label: 'Mock tests' },
];

export const PRACTICE_SORTS = [
  { id: 'correct', label: 'Correct' },
  { id: 'accuracy', label: 'Accuracy' },
  { id: 'attempted', label: 'Attempted' },
];

export const MOCK_SORTS = [
  { id: 'score', label: 'Score' },
  { id: 'tests', label: 'Tests' },
];

export const ACCURACY_MIN_ATTEMPTED = 10;
export const LEADERBOARD_DEFAULT_PAGE_SIZE = 25;
export const LEADERBOARD_MAX_PAGE_SIZE = 50;

const PRACTICE_SORT_IDS = new Set(PRACTICE_SORTS.map((item) => item.id));
const MOCK_SORT_IDS = new Set(MOCK_SORTS.map((item) => item.id));

export function sortsForBoard(board) {
  return board === 'mocks' ? MOCK_SORTS : PRACTICE_SORTS;
}

export function defaultSortForBoard(board) {
  return board === 'mocks' ? 'score' : 'correct';
}

export function parseLeaderboardQuery(searchParams) {
  const boardRaw = String(searchParams.get('board') || 'practice')
    .trim()
    .toLowerCase();
  const board = boardRaw === 'mocks' || boardRaw === 'mock' ? 'mocks' : boardRaw;
  if (board !== 'practice' && board !== 'mocks') {
    return { error: 'Invalid board' };
  }

  const examRaw = String(searchParams.get('exam') || 'overall')
    .trim()
    .toLowerCase();
  const exam = !examRaw || examRaw === 'overall' ? 'overall' : examRaw;
  if (exam !== 'overall' && !EXAM_SLUG_RE.test(exam)) {
    return { error: 'Invalid exam' };
  }

  const sortRaw = String(searchParams.get('sort') || defaultSortForBoard(board))
    .trim()
    .toLowerCase();
  const allowed = board === 'mocks' ? MOCK_SORT_IDS : PRACTICE_SORT_IDS;
  if (!allowed.has(sortRaw)) {
    return { error: 'Invalid sort' };
  }

  const rawPage = Number(searchParams.get('page') || 1);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;

  const rawSize = Number(
    searchParams.get('pageSize') || searchParams.get('limit') || LEADERBOARD_DEFAULT_PAGE_SIZE
  );
  const pageSize = Number.isFinite(rawSize)
    ? Math.min(LEADERBOARD_MAX_PAGE_SIZE, Math.max(1, Math.floor(rawSize)))
    : LEADERBOARD_DEFAULT_PAGE_SIZE;

  return {
    board,
    exam,
    sort: sortRaw,
    page,
    pageSize,
    offset: (page - 1) * pageSize,
  };
}

export function snapshotArea(exam) {
  return exam === 'overall' ? '_overall' : exam;
}
