import { createClient } from '@supabase/supabase-js';
import {
  getChapterCandidates,
  getSubjectCandidates,
  normalizeChapterName,
  chapterNamesMatch,
  sanitizePracticeParam,
  normalizeCategoryKey,
  QUESTIONS_PER_PAGE,
  DIFFICULTIES,
} from '@/features/practice/lib/chapterPracticeUtils';
import { canonicalizeQuestionRow } from '@/features/practice/lib/canonicalizeQuestionContent';
import { rewriteGateImagesInQuestion } from '@/features/practice/lib/server/gateImageMirror';
import { logPracticeMetric } from '@/lib/practiceMetrics';
import { applyPublishedOnly } from '@/lib/examtrackerStatus';

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

const HINDI_SELECT =
  'lang_hi_question_text, lang_hi_options_a, lang_hi_options_b, lang_hi_options_c, lang_hi_options_d, lang_hi_solutiontext';

const QUESTION_SELECT =
  `_id, question, options_A, options_B, options_C, options_D, correct_option, solution, solutiontext, ${HINDI_SELECT}, difficulty, year, subject, chapter, topic, chapter_slug`;

const QUESTION_SELECT_LEGACY =
  `_id, question, options_A, options_B, options_C, options_D, correct_option, solution, solutiontext, ${HINDI_SELECT}, difficulty, year, subject, chapter, topic`;

const QUESTION_SELECT_NO_HI =
  '_id, question, options_A, options_B, options_C, options_D, correct_option, solution, solutiontext, difficulty, year, subject, chapter, topic, chapter_slug';

const QUESTION_SELECT_LEGACY_NO_HI =
  '_id, question, options_A, options_B, options_C, options_D, correct_option, solution, solutiontext, difficulty, year, subject, chapter, topic';

const SET_SELECT = 'directionHTML, lang_hi_direction_html, set_id, set_order';

/** Linked-set columns first; older variants stay as fallbacks until the set migration has run. */
const QUESTION_SELECT_ATTEMPTS = [
  `${QUESTION_SELECT}, ${SET_SELECT}`,
  `${QUESTION_SELECT_LEGACY}, ${SET_SELECT}`,
  QUESTION_SELECT,
  QUESTION_SELECT_LEGACY,
  QUESTION_SELECT_NO_HI,
  QUESTION_SELECT_LEGACY_NO_HI,
];

const hasSetColumns = (selectCols) => selectCols.includes('set_id');

/** Questions stay in `_id` order; linked-set members follow, kept together in set_order. */
function applyPracticeOrder(query, withSets) {
  if (!withSets) return query.order('_id', { ascending: true });
  return query
    .order('set_id', { ascending: true, nullsFirst: true })
    .order('set_order', { ascending: true, nullsFirst: true })
    .order('_id', { ascending: true });
}

/** The shared passage is shown only for linked-set members (other rows keep their old display). */
function keepDirectionForSetsOnly(row) {
  if (!row || row.set_id) return row;
  const { directionHTML: _d, lang_hi_direction_html: _h, ...rest } = row;
  return rest;
}

function isMissingHindiColumnError(error) {
  const msg = String(error?.message || '');
  return (
    error?.code === '42703' ||
    /lang_hi_/i.test(msg) ||
    /column .* does not exist/i.test(msg)
  );
}

function isMissingChapterSlugError(error) {
  const msg = String(error?.message || '');
  return (
    error?.code === '42703' ||
    /chapter_slug/i.test(msg) ||
    /column .* does not exist/i.test(msg)
  );
}

export function slugifyChapter(chapter) {
  return normalizeChapterName(chapter)
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9-]+/g, '');
}

/**
 * Validate + normalize practice query inputs.
 * Works for every exam category on /[category]/[subject]/[chapter]/practice.
 */
export function parseChapterPracticeScope({ category, subject, chapter } = {}) {
  const categoryKey = normalizeCategoryKey(category);
  const chapterRaw = sanitizePracticeParam(chapter);
  const subjectRaw = sanitizePracticeParam(subject);

  if (!categoryKey || !chapterRaw) {
    return { ok: false, error: 'Invalid category or chapter' };
  }

  return {
    ok: true,
    categoryKey,
    chapterRaw,
    subjectRaw: subjectRaw || null,
    chapterSlug: slugifyChapter(chapterRaw),
    chapterCandidates: getChapterCandidates(chapterRaw),
    subjectCandidates: getSubjectCandidates(subjectRaw),
  };
}

function applySubjectFilter(query, subjectCandidates = []) {
  if (!subjectCandidates?.length) return query;
  return query.in('subject', subjectCandidates);
}

function applyChapterFilter(query, matchedChapter, chapterCandidates = []) {
  const candidates = matchedChapter
    ? getChapterCandidates(matchedChapter)
    : chapterCandidates;
  const unique = [...new Set(candidates.filter(Boolean))];
  if (!unique.length) return query.eq('chapter', matchedChapter || '');
  if (unique.length === 1) return query.eq('chapter', unique[0]);
  return query.in('chapter', unique);
}

/**
 * Resolve the canonical `chapter` column value.
 * IMPORTANT: do not filter by chapter_slug — that column is often topic-polluted.
 */
async function resolveMatchedChapter(supabase, scope) {
  const { categoryKey, chapterCandidates, subjectCandidates, chapterRaw } = scope;
  const normalizedInput = normalizeChapterName(chapterRaw);

  for (const candidate of chapterCandidates) {
    let q = supabase
      .from('examtracker')
      .select('_id', { count: 'exact', head: true })
      .eq('category', categoryKey)
      .eq('chapter', candidate);
    q = applyPublishedOnly(q);
    q = applySubjectFilter(q, subjectCandidates);
    const { count, error } = await q;
    if (error) throw error;
    if ((count ?? 0) > 0) return candidate;
  }

  // Fallback: scan distinct chapters for this category (+ subject) and fuzzy-match.
  let listQuery = supabase
    .from('examtracker')
    .select('chapter')
    .eq('category', categoryKey)
    .not('chapter', 'is', null)
    .limit(5000);
  listQuery = applyPublishedOnly(listQuery);
  listQuery = applySubjectFilter(listQuery, subjectCandidates);

  const { data: chaptersData, error: chaptersError } = await listQuery;
  if (chaptersError) throw chaptersError;

  const resolved = [...new Set((chaptersData ?? []).map((r) => r?.chapter).filter(Boolean))].find(
    (ch) => chapterNamesMatch(ch, normalizedInput)
  );

  return resolved ?? null;
}

function applyTopicFilter(query, topic) {
  const t = String(topic || '').trim();
  if (!t) return query;
  return query.eq('topic', t);
}

function applyYearFilter(query, year) {
  const y = String(year || '').trim();
  if (!y) return query;
  return query.eq('year', y);
}

function normalizeYearFilter(year) {
  const y = String(year || '').trim();
  if (!y || y.length > 200) return null;
  return y;
}

function sortYearValues(years) {
  return [...years].sort((a, b) => {
    const yearA = String(a).match(/\d{4}/);
    const yearB = String(b).match(/\d{4}/);
    if (yearA && yearB && yearA[0] !== yearB[0]) {
      return parseInt(yearB[0], 10) - parseInt(yearA[0], 10);
    }
    return String(b).localeCompare(String(a));
  });
}

async function headCount(supabase, scope, matchedChapter, difficulty, topic = null, year = null) {
  let q = supabase
    .from('examtracker')
    .select('_id', { count: 'exact', head: true })
    .eq('category', scope.categoryKey);

  q = applyPublishedOnly(q);
  q = applyChapterFilter(q, matchedChapter, scope.chapterCandidates);
  q = applySubjectFilter(q, scope.subjectCandidates);
  q = applyTopicFilter(q, topic);
  q = applyYearFilter(q, year);

  if (difficulty && DIFFICULTIES.includes(difficulty)) {
    q = q.eq('difficulty', difficulty);
  }

  const { count, error } = await q;
  if (error) throw error;
  return count || 0;
}

async function enrichQuestions(questions, { mirrorImages = false } = {}) {
  let rows = (questions ?? []).map(keepDirectionForSetsOnly).map(canonicalizeQuestionRow);
  if (mirrorImages && process.env.PRACTICE_MIRROR_IMAGES !== '0') {
    rows = await Promise.all(
      rows.map((q) => rewriteGateImagesInQuestion(q).catch(() => q))
    );
  }
  return rows;
}

function emptyCounts(scope) {
  return {
    matchedChapter: null,
    matchedSlug: scope?.chapterSlug || null,
    matchedSubject: scope?.subjectRaw || null,
    counts: { easy: 0, medium: 0, hard: 0 },
    total: 0,
    easy: 0,
    medium: 0,
    hard: 0,
  };
}

export async function fetchChapterCountsServer(
  category,
  chapter,
  subject,
  topic = null,
  year = null
) {
  const scope = parseChapterPracticeScope({ category, subject, chapter });
  if (!scope.ok) {
    logPracticeMetric('chapter_invalid_scope', { category, chapter, subject });
    return emptyCounts(null);
  }

  const supabase = getSupabase();
  const matchedChapter = await resolveMatchedChapter(supabase, scope);
  const topicFilter = String(topic || '').trim() || null;
  const yearFilter = normalizeYearFilter(year);

  if (!matchedChapter) {
    logPracticeMetric('chapter_empty', {
      category: scope.categoryKey,
      chapter: scope.chapterRaw,
      subject: scope.subjectRaw,
      topic: topicFilter,
      year: yearFilter,
    });
    return emptyCounts(scope);
  }

  const [easy, medium, hard, total] = await Promise.all([
    headCount(supabase, scope, matchedChapter, 'easy', topicFilter, yearFilter),
    headCount(supabase, scope, matchedChapter, 'medium', topicFilter, yearFilter),
    headCount(supabase, scope, matchedChapter, 'hard', topicFilter, yearFilter),
    headCount(supabase, scope, matchedChapter, null, topicFilter, yearFilter),
  ]);

  return {
    matchedChapter,
    matchedSlug: scope.chapterSlug,
    matchedSubject: scope.subjectRaw,
    topic: topicFilter,
    year: yearFilter,
    counts: { easy, medium, hard },
    total,
    easy,
    medium,
    hard,
  };
}

/** Distinct year / paper values for chapter practice filter UI (not filtered by year). */
export async function fetchChapterYearsServer(category, chapter, subject, topic = null) {
  const scope = parseChapterPracticeScope({ category, subject, chapter });
  if (!scope.ok) {
    return { years: [], matchedChapter: null, topic: null };
  }

  const supabase = getSupabase();
  const matchedChapter = await resolveMatchedChapter(supabase, scope);
  const topicFilter = String(topic || '').trim() || null;

  if (!matchedChapter) {
    return {
      years: [],
      matchedChapter: null,
      matchedSlug: scope.chapterSlug,
      matchedSubject: scope.subjectRaw,
      topic: topicFilter,
    };
  }

  let query = supabase
    .from('examtracker')
    .select('year')
    .eq('category', scope.categoryKey)
    .not('year', 'is', null)
    .limit(5000);

  query = applyPublishedOnly(query);
  query = applyChapterFilter(query, matchedChapter, scope.chapterCandidates);
  query = applySubjectFilter(query, scope.subjectCandidates);
  query = applyTopicFilter(query, topicFilter);

  const { data, error } = await query;
  if (error) throw error;

  const unique = [
    ...new Set(
      (data ?? [])
        .map((row) => (row?.year == null ? '' : String(row.year).trim()))
        .filter(Boolean)
    ),
  ];

  return {
    years: sortYearValues(unique),
    matchedChapter,
    matchedSlug: scope.chapterSlug,
    matchedSubject: scope.subjectRaw,
    topic: topicFilter,
  };
}

async function runChapterSelect({
  scope,
  matchedChapter,
  difficulty,
  page,
  limit,
  selectCols,
  topic = null,
  year = null,
}) {
  const supabase = getSupabase();
  const offset = (page - 1) * limit;

  let query = applyPracticeOrder(
    supabase
      .from('examtracker')
      .select(selectCols, { count: 'exact' })
      .eq('category', scope.categoryKey),
    hasSetColumns(selectCols)
  ).range(offset, offset + limit - 1);

  query = applyPublishedOnly(query);
  query = applyChapterFilter(query, matchedChapter || scope.chapterRaw, scope.chapterCandidates);
  query = applySubjectFilter(query, scope.subjectCandidates);
  query = applyTopicFilter(query, topic);
  query = applyYearFilter(query, year);

  if (difficulty && DIFFICULTIES.includes(difficulty)) {
    query = query.eq('difficulty', difficulty);
  }

  return query;
}

export async function fetchChapterQuestionsServer({
  category,
  chapter,
  subject,
  difficulty,
  page = 1,
  limit = QUESTIONS_PER_PAGE,
  mirrorImages = false,
  topic = null,
  year = null,
}) {
  const scope = parseChapterPracticeScope({ category, subject, chapter });
  if (!scope.ok) {
    return {
      questions: [],
      hasMore: false,
      totalCount: 0,
      currentPage: 1,
      totalPages: 0,
      matchedChapter: null,
      matchedSlug: null,
      matchedSubject: null,
      error: scope.error,
    };
  }

  const supabase = getSupabase();
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || QUESTIONS_PER_PAGE));
  const matchedChapter = await resolveMatchedChapter(supabase, scope);
  const topicFilter = String(topic || '').trim() || null;
  const yearFilter = normalizeYearFilter(year);

  let data = null;
  let count = null;
  let error = null;
  for (const selectCols of QUESTION_SELECT_ATTEMPTS) {
    ({ data, count, error } = await runChapterSelect({
      scope,
      matchedChapter,
      difficulty,
      page: safePage,
      limit: safeLimit,
      selectCols,
      topic: topicFilter,
      year: yearFilter,
    }));
    if (!error) break;
    if (!isMissingChapterSlugError(error) && !isMissingHindiColumnError(error)) break;
  }
  if (error) throw error;

  const questions = await enrichQuestions(data ?? [], { mirrorImages });
  if (!questions.length) {
    logPracticeMetric('chapter_page_empty', {
      category: scope.categoryKey,
      chapter: scope.chapterRaw,
      subject: scope.subjectRaw,
      topic: topicFilter,
      year: yearFilter,
      difficulty,
      page: safePage,
    });
  }

  const offset = (safePage - 1) * safeLimit;
  return {
    questions,
    hasMore: offset + questions.length < (count ?? 0),
    totalCount: count ?? 0,
    currentPage: safePage,
    totalPages: Math.ceil((count ?? 0) / safeLimit),
    matchedChapter: questions[0]?.chapter ?? matchedChapter,
    matchedSlug: scope.chapterSlug,
    matchedSubject: scope.subjectRaw,
    topic: topicFilter,
    year: yearFilter,
  };
}

export async function fetchChapterQuestionIdsServer({
  category,
  chapter,
  subject,
  difficulty,
  topic = null,
  year = null,
}) {
  const scope = parseChapterPracticeScope({ category, subject, chapter });
  if (!scope.ok) {
    return {
      ids: [],
      matchedChapter: null,
      matchedSlug: null,
      matchedSubject: null,
      error: scope.error,
    };
  }

  const supabase = getSupabase();
  const matchedChapter = await resolveMatchedChapter(supabase, scope);
  const topicFilter = String(topic || '').trim() || null;
  const yearFilter = normalizeYearFilter(year);

  const runIds = async (selectCols) => {
    let query = applyPracticeOrder(
      supabase.from('examtracker').select(selectCols).eq('category', scope.categoryKey),
      hasSetColumns(selectCols)
    );

    query = applyPublishedOnly(query);
    query = applyChapterFilter(query, matchedChapter || scope.chapterRaw, scope.chapterCandidates);
    query = applySubjectFilter(query, scope.subjectCandidates);
    query = applyTopicFilter(query, topicFilter);
    query = applyYearFilter(query, yearFilter);

    if (difficulty && DIFFICULTIES.includes(difficulty)) {
      query = query.eq('difficulty', difficulty);
    }
    return query;
  };

  let data = null;
  let error = null;
  for (const selectCols of [
    '_id, chapter, chapter_slug, set_id, set_order',
    '_id, chapter, set_id, set_order',
    '_id, chapter, chapter_slug',
    '_id, chapter',
  ]) {
    ({ data, error } = await runIds(selectCols));
    if (!error || !isMissingChapterSlugError(error)) break;
  }
  if (error) throw error;

  const rows = data ?? [];
  return {
    ids: rows.map((r) => String(r._id)).filter(Boolean),
    matchedChapter: rows[0]?.chapter ?? matchedChapter,
    matchedSlug: scope.chapterSlug,
    matchedSubject: scope.subjectRaw,
    topic: topicFilter,
    year: yearFilter,
  };
}

export async function fetchChapterQuestionBodiesServer(ids) {
  const supabase = getSupabase();
  const unique = [...new Set((ids ?? []).map(String).filter(Boolean))].slice(0, 20);
  if (!unique.length) return { questions: [] };

  // Only allow opaque ids (uuid / numeric / alphanumeric) — no injection via ids list.
  const safeIds = unique.filter((id) => /^[a-zA-Z0-9_-]{1,64}$/.test(id)).slice(0, 20);
  if (!safeIds.length) return { questions: [] };

  let data = null;
  let error = null;
  for (const selectCols of QUESTION_SELECT_ATTEMPTS) {
    ({ data, error } = await applyPublishedOnly(
      supabase.from('examtracker').select(selectCols).in('_id', safeIds)
    ));
    if (!error) break;
    if (!isMissingChapterSlugError(error) && !isMissingHindiColumnError(error)) break;
  }
  if (error) throw error;

  const questions = await enrichQuestions(data ?? [], { mirrorImages: true });
  return { questions };
}

/** SSR bootstrap payload for chapter practice page. */
export async function fetchChapterPracticeInitialData({
  category,
  chapter,
  subject,
  difficulty = 'easy',
  page = 1,
  limit = QUESTIONS_PER_PAGE,
  topic = null,
  year = null,
}) {
  const safeDifficulty = DIFFICULTIES.includes(difficulty) ? difficulty : 'easy';
  const topicFilter = String(topic || '').trim() || null;
  const yearFilter = normalizeYearFilter(year);

  const [counts, pageData, idsData, yearsData] = await Promise.all([
    fetchChapterCountsServer(category, chapter, subject, topicFilter, yearFilter),
    fetchChapterQuestionsServer({
      category,
      chapter,
      subject,
      difficulty: safeDifficulty,
      page,
      limit,
      mirrorImages: true,
      topic: topicFilter,
      year: yearFilter,
    }),
    fetchChapterQuestionIdsServer({
      category,
      chapter,
      subject,
      difficulty: safeDifficulty,
      topic: topicFilter,
      year: yearFilter,
    }),
    fetchChapterYearsServer(category, chapter, subject, topicFilter),
  ]);

  return {
    counts: {
      easy: counts.easy ?? 0,
      medium: counts.medium ?? 0,
      hard: counts.hard ?? 0,
    },
    totalQ: counts.total ?? 0,
    matchedChapter: pageData.matchedChapter ?? counts.matchedChapter ?? idsData.matchedChapter,
    matchedSlug: pageData.matchedSlug ?? counts.matchedSlug ?? idsData.matchedSlug,
    matchedSubject: pageData.matchedSubject ?? counts.matchedSubject ?? idsData.matchedSubject,
    topic: topicFilter,
    year: yearFilter,
    years: yearsData.years ?? [],
    questions: pageData.questions,
    hasMore: pageData.hasMore,
    difficultyIds: idsData.ids,
    difficulty: safeDifficulty,
  };
}
