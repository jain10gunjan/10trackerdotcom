'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Medal, Trophy } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { parseJsonResponse } from '@/lib/toastAsync';
import {
  LEADERBOARD_BOARDS,
  defaultSortForBoard,
  parseLeaderboardQuery,
  sortsForBoard,
} from '@/features/leaderboard/lib/leaderboardQuery';

const BRAND = '#3F5EB9';

function RankMark({ rank }) {
  if (rank === 1) return <Medal className="h-4 w-4 text-amber-500" aria-hidden />;
  if (rank === 2) return <Medal className="h-4 w-4 text-neutral-400" aria-hidden />;
  if (rank === 3) return <Medal className="h-4 w-4 text-amber-700" aria-hidden />;
  return (
    <span className="min-w-4 text-center text-xs font-semibold tabular-nums text-neutral-500">
      {rank}
    </span>
  );
}

function formatPct(value) {
  return `${Number(value || 0).toFixed(1)}%`;
}

export default function PracticeLeaderboardPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const parsed = useMemo(() => parseLeaderboardQuery(searchParams), [searchParams]);
  const boardType = parsed.error ? 'practice' : parsed.board;
  const exam = parsed.error ? 'overall' : parsed.exam;
  const sort = parsed.error ? defaultSortForBoard(boardType) : parsed.sort;
  const page = parsed.error ? 1 : parsed.page;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [board, setBoard] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        board: boardType,
        exam,
        sort,
        page: String(page),
        pageSize: '25',
      });
      const res = await fetch(`/api/leaderboard?${params}`, { credentials: 'include' });
      const json = await parseJsonResponse(res);
      if (!json.success) {
        setBoard(null);
        setError(json.error || 'Could not load the leaderboard.');
        return;
      }
      setBoard(json);
    } catch (err) {
      console.error(err);
      setBoard(null);
      setError('Could not load the leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [boardType, exam, sort, page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (next) => {
    const nextBoard = next.board ?? boardType;
    const params = new URLSearchParams();
    params.set('board', nextBoard);
    params.set('exam', next.exam ?? exam);
    params.set(
      'sort',
      next.sort ?? (next.board && next.board !== boardType ? defaultSortForBoard(nextBoard) : sort)
    );
    params.set('page', String(next.page ?? 1));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const exams = board?.exams || [];
  const entries = board?.entries || [];
  const totals = board?.totals;
  const yourRank = board?.yourRank;
  const pageCount = board?.pageCount || 1;
  const total = board?.total || 0;
  const isMocks = boardType === 'mocks';
  const examLabel =
    exam === 'overall'
      ? 'All exams'
      : exams.find((item) => item.slug === exam)?.name || exam;
  const rangeStart = total === 0 ? 0 : (page - 1) * 25 + 1;
  const rangeEnd = Math.min(page * 25, total);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#E8EDF8]/80 via-neutral-50 to-neutral-100 text-neutral-900">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-24 sm:px-6 lg:px-8">
        <header className="overflow-hidden rounded-2xl border border-neutral-200/90 bg-white/95 shadow-sm">
          <div className="relative p-5 sm:p-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3F5EB9]/20 bg-[#E8EDF8]/90 px-2.5 py-1 text-[11px] font-semibold text-[#1e2f6b]">
              <Trophy className="h-3.5 w-3.5" style={{ color: BRAND }} />
              Leaderboard
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
              {isMocks ? 'Ranked by mock test score' : 'Ranked by questions you got right'}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 sm:text-base">
              {isMocks
                ? 'Overall and exam-wise mock rankings. Score is the average of each student’s best percentage on every completed test.'
                : 'Overall and exam-wise practice standings from saved questions. Names come from profiles. Email addresses stay private.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {isMocks ? (
                <>
                  <StatChip>{(totals?.testsCompleted || 0).toLocaleString()} tests completed</StatChip>
                  <StatChip>{formatPct(totals?.avgScore)} average score</StatChip>
                  <StatChip>{(totals?.students || 0).toLocaleString()} students</StatChip>
                </>
              ) : (
                <>
                  <StatChip>{(totals?.attempted || 0).toLocaleString()} attempted</StatChip>
                  <StatChip>{(totals?.correct || 0).toLocaleString()} correct</StatChip>
                  <StatChip>{(totals?.students || 0).toLocaleString()} students</StatChip>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="mt-4 rounded-2xl border border-neutral-200 bg-white shadow-sm">
          <div className="border-b border-neutral-100 p-4 sm:p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
              Board
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Leaderboard type">
              {LEADERBOARD_BOARDS.map((item) => (
                <FilterChip
                  key={item.id}
                  active={boardType === item.id}
                  onClick={() => setFilter({ board: item.id, page: 1 })}
                >
                  {item.label}
                </FilterChip>
              ))}
            </div>

            <label className="mt-4 block text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
              Exam
              <select
                className="mt-2 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-medium text-neutral-800 sm:max-w-xs"
                value={exam}
                onChange={(event) => setFilter({ exam: event.target.value, page: 1 })}
              >
                <option value="overall">Overall</option>
                {exams.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
                {exam !== 'overall' && !exams.some((item) => item.slug === exam) ? (
                  <option value={exam}>{examLabel}</option>
                ) : null}
              </select>
            </label>

            <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
              Rank by
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Ranking metric">
              {sortsForBoard(boardType).map((item) => (
                <FilterChip
                  key={item.id}
                  active={sort === item.id}
                  onClick={() => setFilter({ sort: item.id, page: 1 })}
                >
                  {item.label}
                </FilterChip>
              ))}
            </div>
            {!isMocks && sort === 'accuracy' ? (
              <p className="mt-3 text-xs text-neutral-500">
                Accuracy ranks students with at least {board?.minAttempted || 10} attempted
                questions.
              </p>
            ) : null}
          </div>

          {yourRank ? (
            <div className="mx-4 mt-4 rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 sm:mx-5">
              <p className="text-sm text-neutral-800">
                Your rank:{' '}
                <strong className="tabular-nums text-amber-800">#{yourRank.rank}</strong>
                {yourRank.outsidePage ? ' · not on this page' : ''}
              </p>
              <p className="mt-1 text-xs tabular-nums text-neutral-600">
                {isMocks
                  ? `${formatPct(yourRank.avgScore)} average · ${yourRank.testsCompleted} ${yourRank.testsCompleted === 1 ? 'test' : 'tests'} · best ${formatPct(yourRank.bestScore)}`
                  : `${yourRank.correct} correct · ${yourRank.attempted} attempted · ${formatPct(yourRank.accuracy)} accuracy`}
              </p>
            </div>
          ) : user ? (
            <p className="mx-4 mt-4 text-xs text-neutral-500 sm:mx-5">
              {isMocks
                ? 'Complete a mock test to appear on this board.'
                : 'Practise a few questions to appear on this board.'}
            </p>
          ) : (
            <p className="mx-4 mt-4 text-xs text-neutral-500 sm:mx-5">
              <Link
                href={`/sign-in?redirect=${encodeURIComponent('/leaderboard')}`}
                className="font-semibold text-neutral-800 underline"
              >
                Sign in
              </Link>{' '}
              to see your rank.
            </p>
          )}

          <div className="p-4 sm:p-5">
            {loading ? (
              <p className="py-10 text-center text-sm text-neutral-500">Loading rankings…</p>
            ) : error ? (
              <p className="py-10 text-center text-sm text-neutral-600">{error}</p>
            ) : entries.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-neutral-600">
                  {isMocks
                    ? `No completed mock tests yet for ${examLabel}.`
                    : `No ranked practice yet for ${examLabel}.`}
                </p>
                <Link
                  href={
                    isMocks
                      ? exam === 'overall'
                        ? '/exams'
                        : `/mock-test/${exam}`
                      : exam === 'overall'
                        ? '/exams'
                        : `/${exam}`
                  }
                  className="mt-3 inline-flex text-sm font-semibold text-neutral-900 underline"
                >
                  {isMocks ? 'Take a mock test' : 'Start practising'}
                </Link>
              </div>
            ) : (
              <>
                <ol className="divide-y divide-neutral-100">
                  {entries.map((entry) => (
                    <li key={`${entry.rank}-${entry.displayName}`} className="flex items-center gap-3 py-3">
                      <div className="flex w-8 shrink-0 justify-center">
                        <RankMark rank={entry.rank} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-neutral-900">
                          {entry.displayName}
                        </p>
                        <p className="text-xs tabular-nums text-neutral-500 sm:hidden">
                          {isMocks
                            ? `${formatPct(entry.avgScore)} · ${entry.testsCompleted} ${entry.testsCompleted === 1 ? 'test' : 'tests'}`
                            : `${entry.correct} correct · ${entry.attempted} attempted · ${formatPct(entry.accuracy)}`}
                        </p>
                      </div>
                      <div className="hidden shrink-0 text-right text-xs tabular-nums text-neutral-600 sm:block">
                        {isMocks ? (
                          <>
                            <p>
                              <span className="font-semibold text-neutral-900">
                                {formatPct(entry.avgScore)}
                              </span>{' '}
                              average
                            </p>
                            <p>
                              {entry.testsCompleted} {entry.testsCompleted === 1 ? 'test' : 'tests'} · best {formatPct(entry.bestScore)}
                            </p>
                          </>
                        ) : (
                          <>
                            <p>
                              <span className="font-semibold text-neutral-900">{entry.correct}</span>{' '}
                              correct
                            </p>
                            <p>
                              {entry.attempted} attempted · {formatPct(entry.accuracy)}
                            </p>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
                  <p className="text-xs tabular-nums text-neutral-500">
                    {rangeStart}–{rangeEnd} of {total.toLocaleString()} students
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1 || loading}
                      onClick={() => setFilter({ page: page - 1 })}
                      className="rounded-lg border border-neutral-200 px-3 py-1.5 text-sm font-medium text-neutral-700 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-xs tabular-nums text-neutral-600">
                      Page {page} of {pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={page >= pageCount || loading}
                      onClick={() => setFilter({ page: page + 1 })}
                      className="rounded-lg border border-neutral-200 px-3 py-1.5 text-sm font-medium text-neutral-700 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatChip({ children }) {
  return (
    <span className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-semibold tabular-nums text-neutral-800">
      {children}
    </span>
  );
}

function FilterChip({ active, onClick, children }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
        active
          ? 'bg-neutral-900 text-white'
          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
      }`}
    >
      {children}
    </button>
  );
}
