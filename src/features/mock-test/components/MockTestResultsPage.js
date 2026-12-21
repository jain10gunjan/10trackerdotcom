"use client";
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  categoryMatches,
  formatDurationShort,
  formatDurationLong,
  usesGateMarking,
  usesJeeMainMarking,
  usesMhtCetMarking,
  usesViteeeMarking,
  usesWbjeeMarking,
  usesKcetMarking,
  usesCatMarking,
  computeMhtCetPacing,
  computeKcetPacing,
} from '@/features/mock-test/lib/mockTestUtils';
import { CAT_SECTIONS } from '@/features/mock-test/lib/catBlueprint';
import { useAuth } from '@/context/AuthContext';
import { createClient } from "@supabase/supabase-js";
import { MathJax, MathJaxContext } from "better-react-mathjax";
import {
  CheckCircle,
  XCircle,
  AlertCircle,
  ChevronDown,
  Clock,
  BookOpen,
  ArrowLeft,
  BarChart3,
  Target
} from "lucide-react";
import toast from 'react-hot-toast';
import MockTestSubpageHeader from '@/features/mock-test-hub/components/MockTestSubpageHeader';
import MockTestBreadcrumb from '@/features/mock-test/components/MockTestBreadcrumb';
import ShareResultsCard from '@/features/mock-test/components/ShareResultsCard';
import TestRankSummary from '@/features/mock-test/components/TestRankSummary';
import BackToOgPathChip from '@/features/og-trackers/components/BackToOgPathChip';
import DayPassUpsell from '@/features/credits/components/DayPassUpsell';

// MathJax 3 config (same as attempt page) so $...$ and $$...$$ are processed
const MATHJAX_CONFIG = {
  tex: {
    inlineMath: [['$', '$'], ['\\(', '\\)']],
    displayMath: [['$$', '$$'], ['\\[', '\\]']],
    processEscapes: true,
  },
  messageStyle: 'none',
  showMathMenu: false,
};

// Normalize LaTeX: [latex]...[/latex] → $...$ for MathJax
function convertLatexTags(text) {
  if (!text) return text;
  return String(text)
    .replace(/\[latex\]/g, '$')
    .replace(/\[\/latex\]/g, '$');
}

// Supabase configuration
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// Renders HTML and triggers MathJax typeset so $...$ and $$...$$ are processed (wrapper + manual typeset for dynamic HTML)
const MathHtml = React.memo(function MathHtml({ html, className = '', as: Tag = 'div' }) {
  const ref = useRef(null);

  const normalizedHtml = useMemo(() => convertLatexTags(html), [html]);

  useEffect(() => {
    if (!ref.current || !normalizedHtml || typeof window === 'undefined') return;
    const node = ref.current;
    const id = setTimeout(() => {
      if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
        window.MathJax.typesetPromise([node]).catch(() => {});
      }
    }, 50);
    return () => clearTimeout(id);
  }, [normalizedHtml]);

  if (!normalizedHtml) return null;
  return (
    <MathJax inline dynamic>
      <Tag ref={ref} className={className} dangerouslySetInnerHTML={{ __html: normalizedHtml }} />
    </MathJax>
  );
});

const FILTER_TABS = [
  { key: 'all', label: 'All', icon: BarChart3 },
  { key: 'correct', label: 'Correct', icon: CheckCircle },
  { key: 'incorrect', label: 'Incorrect', icon: XCircle },
  { key: 'unanswered', label: 'Skipped', icon: AlertCircle }
];

export default function TestResultPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { instanceid: attemptId, examcategory } = useParams();
  const isBackupMode = searchParams.get('backup') === 'true';

  const userEmail = useMemo(
    () =>
      user?.primaryEmailAddress?.emailAddress ||
      user?.emailAddresses?.[0]?.emailAddress ||
      user?.email ||
      null,
    [user]
  );
  const categoryLabel = useMemo(
    () => (examcategory?.toUpperCase?.() || 'GATE CSE').replace(/-/g, ' '),
    [examcategory]
  );

  const [isLoading, setIsLoading] = useState(true);
  const [attempt, setAttempt] = useState(null);
  const [testInfo, setTestInfo] = useState(null);
  const [topicBreakdown, setTopicBreakdown] = useState({});
  const [expandedTopics, setExpandedTopics] = useState({});
  const [enhancedQuestions, setEnhancedQuestions] = useState({});
  const [activeTab, setActiveTab] = useState('all');

  const fetchAttemptDetails = useCallback(async () => {
    if (!attemptId || !userEmail) return;
    const startTime = Date.now();
    try {
      setIsLoading(true);
      const { data: attemptData, error: attemptError } = await fetchAttemptData(attemptId, userEmail);
      if (attemptError || !attemptData) {
        toast.error('Test attempt not found or unauthorized');
        router.push(`/mock-test/${examcategory}?tab=progress`);
        return;
      }
      if (
        attemptData.mock_tests?.category &&
        !categoryMatches(attemptData.mock_tests.category, examcategory)
      ) {
        toast.error('This result does not match the selected exam category');
        router.push(`/mock-test/${examcategory}?tab=progress`);
        return;
      }

      setAttempt(attemptData);
      setTestInfo(attemptData.mock_tests);

      const backupKey = `test_backup_${attemptId}`;
      if (isBackupMode && typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem(backupKey);
          if (raw?.trim()) {
            let backup;
            try {
              backup = JSON.parse(raw);
            } catch {
              backup = null;
            }
            if (!backup) {
              /* ignore corrupt backup */
            } else {
            toast('Showing locally backed-up answers (submission may be incomplete)', {
              icon: '⚠️',
              duration: 6000,
            });
            if (backup.stats) {
              setAttempt((prev) =>
                prev
                  ? {
                      ...prev,
                      score: backup.stats.score ?? prev.score,
                      percentage: backup.stats.percentage ?? prev.percentage,
                      correct_answers: backup.stats.correct ?? prev.correct_answers,
                      wrong_answers: backup.stats.incorrect ?? prev.wrong_answers,
                      unanswered: backup.stats.skipped ?? prev.unanswered,
                    }
                  : prev
              );
            }
            }
          }
        } catch (e) {
          console.warn('Could not read local backup', e);
        }
      }

      const questionIds = (attemptData.all_questions || []).map((q) => q.id).filter(Boolean);
      if (questionIds.length === 0) {
        toast.error('No questions found in this test attempt');
        setIsLoading(false);
        return;
      }

      const { data: questionsData, error: questionsError } = await fetchQuestionsData(questionIds);
      if (questionsError) {
        setIsLoading(false);
        return;
      }

      const { questionsMap, answersMap } = buildMaps(questionsData, attemptData.answers);
      const { breakdown, enhancedQuestions: enhanced } = buildBreakdown(
        attemptData.all_questions || [],
        questionsMap,
        answersMap
      );
      setTopicBreakdown(breakdown);
      setEnhancedQuestions(enhanced);

      if (startTime) {
        const duration = Date.now() - startTime;
        if (process.env.NODE_ENV === 'development' && duration > 500) {
          console.warn(`Fetch completed in ${duration}ms`);
        }
      }
    } catch (err) {
      console.error('Error in fetchAttemptDetails:', err);
      toast.error('Failed to load test results');
      router.push(`/mock-test/${examcategory}?tab=progress`);
    } finally {
      setIsLoading(false);
    }
  }, [attemptId, userEmail, examcategory, router, isBackupMode]);

  useEffect(() => {
    if (authLoading) return;
    if (attemptId && userEmail) fetchAttemptDetails();
  }, [authLoading, attemptId, userEmail, fetchAttemptDetails]);

  // --- Helpers ---
  const fetchAttemptData = async (attemptId, userEmail) => {
    return supabase
      .from("user_test_attempts")
      .select(`
        id,
        test_id,
        user_email,
        started_at,
        submitted_at,
        duration_taken,
        total_questions,
        attempted_questions,
        correct_answers,
        wrong_answers,
        unanswered,
        score,
        percentage,
        is_completed,
        answers,
        all_questions,
        quick_stats,
        final_stats,
        mock_tests (
          name,
          duration,
          difficulty,
          category
        )
      `)
      .eq("id", attemptId)
      .eq("user_email", userEmail)
      .eq("is_completed", true)
      .single();
  };

  const fetchQuestionsData = async (questionIds) => {
    const baseCols =
      "_id, topic, category, difficulty, year, subject, question, options_A, options_B, options_C, options_D, correct_option, solution, questionCode, questionImage, solutiontext, topicList, topic_list";
    const result = await supabase
      .from("examtracker")
      .select(`${baseCols}, directionHTML, set_id, set_order`)
      .in("_id", questionIds);
    if (result.error && (result.error.code === "42703" || /set_id|set_order|does not exist/i.test(result.error.message || ""))) {
      return supabase.from("examtracker").select(baseCols).in("_id", questionIds);
    }
    return result;
  };

  const withSetPassage = (fullQ) => {
    if (!fullQ?.question) return null;
    if (!fullQ.set_id || !fullQ.directionHTML) return fullQ.question;
    return `<div style="margin-bottom:0.75rem;padding:0.75rem;border-left:4px solid #3b82f6;background:#eff6ff;border-radius:0 0.5rem 0.5rem 0">${fullQ.directionHTML}</div>${fullQ.question}`;
  };

  const buildMaps = (questionsData, answers) => {
    const questionsMap = new Map();
    const answersMap = new Map();

    questionsData?.forEach((q) => questionsMap.set(q._id, q));
    answers?.forEach((a) => answersMap.set(a.questionId, a));

    return { questionsMap, answersMap };
  };

  const buildBreakdown = (allQuestions, questionsMap, answersMap) => {
    const breakdown = {};
    const enhancedQuestions = [];

    allQuestions.forEach((q, idx) => {
      const fullQ = questionsMap.get(q.id);
      const ans = answersMap.get(q.id);

      const topic =
        fullQ?.topic || fullQ?.subject || q.topic || q.subject || "General";

      if (!breakdown[topic]) {
        breakdown[topic] = {
          correct: [],
          incorrect: [],
          unanswered: [],
          timeSpent: 0,
          totalQuestions: 0,
          subject: fullQ?.subject || q.subject || topic,
          difficulty: fullQ?.difficulty || q.difficulty || "medium",
        };
      }

      const enriched = {
        ...q,
        ...fullQ,
        question_order: idx + 1,
        userAnswer: ans?.userAnswer ?? "",
        correctAnswer: fullQ?.correct_option || q.correct_option,
        isCorrect: ans?.isCorrect ?? false,
        timeSpent: ans?.timeSpent ?? 0,
        isAttempted: Boolean(ans?.userAnswer),
        isMarkedForReview: ans?.isMarkedForReview ?? false,
        hasFullData: !!fullQ,
        questionText: withSetPassage(fullQ) || q.question || "Question text not available",
        options: fullQ
          ? { A: fullQ.options_A, B: fullQ.options_B, C: fullQ.options_C, D: fullQ.options_D }
          : (q.options || {}),
        solution: fullQ?.solution || q.solution,
        solutionText: fullQ?.solutiontext || q.solutiontext,
        questionImage: fullQ?.questionImage,
        questionCode: fullQ?.questionCode,
        topicList: fullQ?.topic_list || fullQ?.topicList || [],
        category: fullQ?.category || q.category,
        year: fullQ?.year || q.year,
        difficulty: fullQ?.difficulty || q.difficulty || "medium",
      };

      enhancedQuestions.push(enriched);

      breakdown[topic].totalQuestions++;
      if (enriched.isAttempted) {
        enriched.isCorrect
          ? breakdown[topic].correct.push(enriched)
          : breakdown[topic].incorrect.push(enriched);
      } else {
        breakdown[topic].unanswered.push(enriched);
      }
      breakdown[topic].timeSpent += enriched.timeSpent;
    });

    // add stats
    Object.values(breakdown).forEach((topicData) => {
      const attempted = topicData.correct.length + topicData.incorrect.length;
      topicData.accuracy =
        topicData.totalQuestions > 0
          ? Math.round((topicData.correct.length / (attempted || 1)) * 100)
          : 0;
      topicData.attemptedCount = attempted;
      topicData.averageTime = attempted > 0
        ? Math.round(topicData.timeSpent / attempted)
        : 0;
    });

    return { breakdown, enhancedQuestions };
  };

  const getAccuracyColor = useCallback((accuracy) => {
    if (accuracy >= 80) return 'text-green-600';
    if (accuracy >= 60) return 'text-amber-600';
    if (accuracy >= 40) return 'text-orange-600';
    return 'text-red-600';
  }, []);

  const toggleTopic = useCallback((topic) => {
    setExpandedTopics((prev) => ({ ...prev, [topic]: !prev[topic] }));
  }, []);

  const filteredQuestions = useMemo(() => {
    return Object.entries(topicBreakdown).reduce((acc, [topic, data]) => {
      if (activeTab === 'all') acc[topic] = data;
      else if (activeTab === 'correct') acc[topic] = { ...data, incorrect: [], unanswered: [] };
      else if (activeTab === 'incorrect') acc[topic] = { ...data, correct: [], unanswered: [] };
      else if (activeTab === 'unanswered') acc[topic] = { ...data, correct: [], incorrect: [] };
      return acc;
    }, {});
  }, [topicBreakdown, activeTab]);

  // Show loading until auth is resolved; then show loading again while fetching data (never flash "Sign in required" first)
  if (authLoading) {
    return (
      <div className="pt-24 min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-50/70 via-neutral-50 to-neutral-100 flex items-center justify-center">
        <div className="text-center max-w-xs px-4">
          <div className="w-12 h-12 sm:w-16 sm:h-16 border-2 border-neutral-200 rounded-full animate-spin border-t-emerald-600 mx-auto mb-4" />
          <p className="text-sm sm:text-base text-neutral-600 font-medium">Checking sign-in…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="pt-24 min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-50/70 via-neutral-50 to-neutral-100 flex items-center justify-center px-4">
        <div className="text-center p-6 sm:p-8 bg-white rounded-2xl shadow-sm border border-neutral-200 max-w-md w-full">
          <BookOpen className="w-12 h-12 text-emerald-600 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-neutral-900 mb-2">Sign in required</h2>
          <p className="text-neutral-600 text-sm sm:text-base">Sign in to view test results.</p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="pt-24 min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-50/70 via-neutral-50 to-neutral-100 flex items-center justify-center">
        <div className="text-center max-w-xs px-4">
          <div className="w-12 h-12 sm:w-16 sm:h-16 border-2 border-neutral-200 rounded-full animate-spin border-t-emerald-600 mx-auto mb-4" />
          <p className="text-sm sm:text-base text-neutral-600 font-medium">Loading results…</p>
        </div>
      </div>
    );
  }

  if (!attempt || !testInfo) {
    return (
      <div className="pt-24 min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-50/70 via-neutral-50 to-neutral-100 flex items-center justify-center px-4">
        <div className="text-center p-6 sm:p-8 bg-white rounded-2xl shadow-sm border border-neutral-200 max-w-md w-full">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-neutral-900 mb-2">Attempt not found</h2>
          <p className="text-neutral-600 text-sm sm:text-base mb-4">The requested test attempt could not be found.</p>
          <Link
            href={`/mock-test/${examcategory}?tab=progress`}
            className="inline-flex items-center gap-2 text-emerald-700 font-semibold hover:text-emerald-800"
          >
            <ArrowLeft className="w-4 h-4" /> Back to progress
          </Link>
        </div>
      </div>
    );
  }

  const testName = testInfo?.name || 'Test result';
  const gateMarking =
    attempt?.quick_stats?.markingScheme === 'gate' ||
    attempt?.final_stats?.markingScheme === 'gate' ||
    usesGateMarking(examcategory);
  const jeeMarking =
    !gateMarking &&
    (attempt?.quick_stats?.markingScheme === 'jee-main' ||
      attempt?.final_stats?.markingScheme === 'jee-main' ||
      usesJeeMainMarking(examcategory));
  const mhtMarking =
    !gateMarking &&
    !jeeMarking &&
    (attempt?.quick_stats?.markingScheme === 'mht-cet' ||
      attempt?.final_stats?.markingScheme === 'mht-cet' ||
      usesMhtCetMarking(examcategory));
  const viteeeMarking =
    !gateMarking &&
    !jeeMarking &&
    !mhtMarking &&
    (attempt?.quick_stats?.markingScheme === 'viteee' ||
      attempt?.final_stats?.markingScheme === 'viteee' ||
      usesViteeeMarking(examcategory));
  const wbjeeMarking =
    !gateMarking &&
    !jeeMarking &&
    !mhtMarking &&
    !viteeeMarking &&
    (attempt?.quick_stats?.markingScheme === 'wbjee' ||
      attempt?.final_stats?.markingScheme === 'wbjee' ||
      usesWbjeeMarking(examcategory));
  const kcetMarking =
    !gateMarking &&
    !jeeMarking &&
    !mhtMarking &&
    !viteeeMarking &&
    !wbjeeMarking &&
    (attempt?.quick_stats?.markingScheme === 'kcet' ||
      attempt?.final_stats?.markingScheme === 'kcet' ||
      usesKcetMarking(examcategory));
  const catMarking =
    !gateMarking &&
    !jeeMarking &&
    !mhtMarking &&
    !viteeeMarking &&
    !wbjeeMarking &&
    !kcetMarking &&
    (attempt?.quick_stats?.markingScheme === 'cat' ||
      attempt?.final_stats?.markingScheme === 'cat' ||
      usesCatMarking(examcategory));
  const marksStyle = gateMarking || jeeMarking || mhtMarking || viteeeMarking || wbjeeMarking || kcetMarking || catMarking;
  const pacing =
    attempt?.final_stats?.pacing ||
    attempt?.quick_stats?.pacing ||
    (mhtMarking
      ? computeMhtCetPacing({
          questions: attempt?.all_questions || [],
          answers: attempt?.answers || [],
        })
      : kcetMarking
        ? computeKcetPacing({
            questions: attempt?.all_questions || [],
            answers: attempt?.answers || [],
          })
        : null);
  const netMarks =
    attempt?.quick_stats?.netMarks ??
    attempt?.final_stats?.netMarks ??
    attempt?.score;
  const maxMarks =
    attempt?.quick_stats?.maxMarks ??
    attempt?.final_stats?.maxMarks ??
    (jeeMarking
      ? (attempt?.total_questions || 0) * 4
      : mhtMarking && (attempt?.total_questions || 0) === 150
        ? 200
        : viteeeMarking
          ? (attempt?.total_questions || 0) * 4
          : wbjeeMarking && (attempt?.total_questions || 0) === 155
            ? 200
            : kcetMarking
              ? attempt?.total_questions
              : catMarking
                ? (attempt?.total_questions || 0) === 68
                  ? 204
                  : (attempt?.total_questions || 0) * 3
              : attempt?.total_questions);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-50/70 via-neutral-50 to-neutral-100 pt-24 pb-16">
      <MathJaxContext config={MATHJAX_CONFIG}>
        <div className="max-w-6xl mx-auto py-5 px-4 sm:px-6 lg:px-8">
          <MockTestSubpageHeader
            backHref={`/mock-test/${examcategory}?tab=progress`}
            backLabel="Back to mock tests"
            title={testName}
            description={`${categoryLabel} · ${testInfo.difficulty || 'Mixed'} difficulty`}
          />
          <div className="mb-3">
            <BackToOgPathChip />
          </div>

            {/* Score hero */}
            <div className="bg-white rounded-2xl shadow-sm border border-neutral-200/90 mb-4 sm:mb-5 overflow-hidden">
              <div className="p-4 sm:p-5">
                <div className="flex flex-wrap gap-2 mb-4">
                  <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-full text-xs font-semibold border border-emerald-100">
                    {testInfo.category || categoryLabel}
                  </span>
                  <span className="px-2.5 py-1 bg-neutral-100 text-neutral-700 rounded-full text-xs font-semibold">
                    {testInfo.difficulty || '—'}
                  </span>
                  {gateMarking ? (
                    <span className="px-2.5 py-1 bg-amber-50 text-amber-800 rounded-full text-xs font-semibold border border-amber-100">
                      GATE +1 / −⅓
                    </span>
                  ) : null}
                  {jeeMarking ? (
                    <span className="px-2.5 py-1 bg-sky-50 text-sky-800 rounded-full text-xs font-semibold border border-sky-100">
                      JEE +4 / −1
                    </span>
                  ) : null}
                  {mhtMarking ? (
                    <span className="px-2.5 py-1 bg-teal-50 text-teal-800 rounded-full text-xs font-semibold border border-teal-100">
                      MHT-CET · no negative
                    </span>
                  ) : null}
                  {viteeeMarking ? (
                    <span className="px-2.5 py-1 bg-indigo-50 text-indigo-800 rounded-full text-xs font-semibold border border-indigo-100">
                      VITEEE +4 / −1
                    </span>
                  ) : null}
                  {wbjeeMarking ? (
                    <span className="px-2.5 py-1 bg-sky-50 text-sky-900 rounded-full text-xs font-semibold border border-sky-100">
                      WBJEE · Cat 1 −0.25 · Cat 2 −0.5 · Cat 3 none
                    </span>
                  ) : null}
                  {kcetMarking ? (
                    <span className="px-2.5 py-1 bg-amber-50 text-amber-900 rounded-full text-xs font-semibold border border-amber-100">
                      KCET · +1 · no negative
                    </span>
                  ) : null}
                  {catMarking ? (
                    <span className="px-2.5 py-1 bg-violet-50 text-violet-900 rounded-full text-xs font-semibold border border-violet-100">
                      CAT · +3 · −1 MCQ · 0 TITA
                    </span>
                  ) : null}
                </div>
                <div className="mb-4 p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-700 to-emerald-800 text-white">
                  <p className="text-[11px] text-emerald-100 uppercase tracking-wider font-semibold mb-1">Overall score</p>
                  {marksStyle ? (
                    <p className="text-2xl sm:text-3xl font-bold">
                      {netMarks} <span className="text-lg font-medium text-emerald-100/80">/ {maxMarks} marks</span>
                      <span className="block text-sm font-normal text-emerald-100/70 mt-1">
                        ({attempt.percentage}% of max)
                      </span>
                    </p>
                  ) : (
                    <p className="text-2xl sm:text-3xl font-bold">{attempt.percentage}%</p>
                  )}
                </div>

                <DayPassUpsell
                  message={(price) =>
                    `You finished this mock. Unlimited practice and mocks are ₹${price} for 24 hours.`
                  }
                />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                  <div className="bg-emerald-50 p-3 sm:p-4 rounded-xl border border-emerald-100">
                    <div className="flex items-center justify-between mb-1">
                      <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 flex-shrink-0" />
                      <span className="text-lg sm:text-2xl font-bold text-emerald-900 tabular-nums">{attempt.correct_answers}</span>
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-emerald-700">Correct</div>
                  </div>
                  <div className="bg-rose-50 p-3 sm:p-4 rounded-xl border border-rose-100">
                    <div className="flex items-center justify-between mb-1">
                      <XCircle className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 flex-shrink-0" />
                      <span className="text-lg sm:text-2xl font-bold text-rose-900 tabular-nums">{attempt.wrong_answers}</span>
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-rose-700">Incorrect</div>
                  </div>
                  <div className="bg-amber-50 p-3 sm:p-4 rounded-xl border border-amber-100">
                    <div className="flex items-center justify-between mb-1">
                      <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 flex-shrink-0" />
                      <span className="text-lg sm:text-2xl font-bold text-amber-900 tabular-nums">{attempt.unanswered}</span>
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-amber-700">Skipped</div>
                  </div>
                  <div className="bg-neutral-50 p-3 sm:p-4 rounded-xl border border-neutral-200">
                    <div className="flex items-center justify-between mb-1">
                      <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-neutral-600 flex-shrink-0" />
                      <span className="text-lg sm:text-2xl font-bold text-neutral-900 tabular-nums">
                        {formatDurationShort(attempt.duration_taken)}
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-neutral-700">Time</div>
                  </div>
                </div>

                {viteeeMarking ? (
                  <p className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
                    Wrong answers: <strong>{attempt.wrong_answers ?? 0}</strong> (−1 each,{' '}
                    {attempt.final_stats?.guessing?.penalty ?? attempt.wrong_answers ?? 0} marks lost).
                    Left blank: <strong>{attempt.unanswered ?? 0}</strong> (0 marks). Guess only after
                    eliminating two options.
                  </p>
                ) : null}

                {wbjeeMarking ? (
                  <p className="mt-3 rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-950">
                    Penalty lost: <strong>{attempt.final_stats?.wbjee?.penalty ?? attempt.quick_stats?.wbjee?.penalty ?? 0}</strong> marks
                    (Category 1 wrong × 0.25, Category 2 wrong × 0.5). Category 2 wrong:{' '}
                    <strong>{attempt.final_stats?.wbjee?.cat2Wrong ?? attempt.quick_stats?.wbjee?.cat2Wrong ?? 0}</strong>.
                    Each of those costs 2.5 versus a correct answer (0.5 lost plus the 2 not gained). Leave Category 2 numericals until the end.
                  </p>
                ) : null}

                {catMarking ? (
                  <div className="mt-3 rounded-xl border border-violet-100 bg-violet-50 px-3 py-2 text-xs text-violet-950">
                    <p>
                      Raw score <strong>{netMarks}</strong> / {maxMarks}. CAT percentiles are normalised across slots, so this raw score is only a rough guide next to a past-year slot table.
                    </p>
                    <ul className="mt-2 space-y-1">
                      {(attempt?.total_questions === 68
                        ? CAT_SECTIONS.map((section) => section.label)
                        : Object.keys(
                            attempt?.final_stats?.subjectStats || attempt?.quick_stats?.subjectStats || {}
                          )
                      ).map((label) => {
                        const stats =
                          attempt?.final_stats?.subjectStats?.[label] ||
                          attempt?.quick_stats?.subjectStats?.[label] ||
                          {};
                        const sectionSize =
                          attempt?.total_questions === 68
                            ? CAT_SECTIONS.find((section) => section.label === label)
                            : null;
                        const attempted = stats.attempted || 0;
                        const correct = stats.correct || 0;
                        const accuracy = attempted > 0 ? Math.round((correct / attempted) * 1000) / 10 : 0;
                        const sectionCount = sectionSize ? sectionSize.end - sectionSize.start : null;
                        return (
                          <li key={label}>
                            <strong>{label}</strong>: {attempted}
                            {sectionCount ? ` of ${sectionCount}` : ''} attempted, {correct} correct, {accuracy}% accuracy, net {stats.netMarks || 0}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {(mhtMarking || kcetMarking) && pacing ? (
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-violet-100 bg-violet-50 p-3">
                      <p className="text-lg font-bold text-violet-900 tabular-nums">{pacing.guessed ?? 0}</p>
                      <p className="text-xs font-medium text-violet-800">Guessed</p>
                      <p className="mt-1 text-[11px] text-violet-700/80">
                        {kcetMarking
                          ? 'Answered in under 15s (Physics/Chemistry) or 20s (Mathematics). A high guess count means those chapters need more study.'
                          : 'Answered in under 12s (Physics/Chemistry) or 20s (Mathematics).'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                      <p className="text-lg font-bold text-neutral-900 tabular-nums">{pacing.unseen ?? 0}</p>
                      <p className="text-xs font-medium text-neutral-700">Left unseen</p>
                      <p className="mt-1 text-[11px] text-neutral-500">
                        Never opened. With no negative marking, these should be zero.
                        {pacing.seenBlank ? ` ${pacing.seenBlank} opened and left blank.` : ''}
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 sm:mt-6 grid gap-4 sm:grid-cols-1 lg:grid-cols-2">
                  <TestRankSummary
                    examcategory={examcategory}
                    testId={attempt.test_id}
                    user={user}
                    testName={testName}
                  />
                  <ShareResultsCard
                    testName={testName}
                    scoreLabel={marksStyle ? `${netMarks}/${maxMarks} marks` : `${attempt.percentage}%`}
                    percentage={attempt.percentage}
                    examcategory={examcategory}
                    attemptId={attemptId}
                  />
                </div>

                <div className="mt-4 sm:mt-6 pt-4 sm:pt-6 border-t border-neutral-200">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 text-xs sm:text-sm text-neutral-600">
                    <div>
                      <span className="font-medium text-neutral-500">Started</span>
                      <div className="text-neutral-800">{new Date(attempt.started_at).toLocaleString()}</div>
                    </div>
                    <div>
                      <span className="font-medium text-neutral-500">Submitted</span>
                      <div className="text-neutral-800">{new Date(attempt.submitted_at).toLocaleString()}</div>
                    </div>
                    <div>
                      <span className="font-medium text-neutral-500">Questions</span>
                      <div className="text-neutral-800">{attempt.attempted_questions}/{attempt.total_questions}</div>
                    </div>
                    <div>
                      <span className="font-medium text-neutral-500">Duration</span>
                      <div className="text-neutral-800">{formatDurationLong(attempt.duration_taken)}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="bg-white rounded-xl shadow-sm border border-neutral-200 mb-4 sm:mb-6 overflow-hidden">
              <div className="p-1 sm:p-2 flex overflow-x-auto scrollbar-hide gap-1">
                {FILTER_TABS.map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex-1 min-w-0 flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl font-semibold text-sm transition-all whitespace-nowrap ${
                      activeTab === tab.key
                        ? 'bg-emerald-600 text-white'
                        : 'text-neutral-600 hover:bg-neutral-100'
                    }`}
                  >
                    <tab.icon className="w-4 h-4 flex-shrink-0" />
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Topic Breakdown */}
            <div className="space-y-3 sm:space-y-4">
              {Object.keys(filteredQuestions).length === 0 ? (
                <div className="text-center py-10 sm:py-12 px-4 bg-white rounded-xl shadow-sm border border-neutral-200">
                  <AlertCircle className="w-10 h-10 sm:w-12 sm:h-12 text-neutral-400 mx-auto mb-3" />
                  <p className="text-neutral-600 text-sm sm:text-base">No questions for this filter.</p>
                </div>
              ) : (
                Object.entries(filteredQuestions).map(([topic, data]) => {
                  const total = data.correct.length + data.incorrect.length + data.unanswered.length;
                  if (total === 0) return null;
                  const accuracy = total > 0 ? (data.correct.length / total) * 100 : 0;
                  const isExpanded = expandedTopics[topic];

                  return (
                    <div key={topic} className="bg-white rounded-xl shadow-sm border border-neutral-200 overflow-hidden">
                      <button
                        type="button"
                        className="w-full p-4 sm:p-5 text-left cursor-pointer hover:bg-neutral-50 transition-colors focus:outline-none focus:ring-2 focus:ring-neutral-200 focus:ring-inset"
                        onClick={() => toggleTopic(topic)}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-2">
                              <div className="w-1 h-6 sm:h-8 bg-neutral-400 rounded-full flex-shrink-0" />
                              <h3 className="text-base sm:text-lg font-semibold text-neutral-900 truncate">{topic}</h3>
                              <span className={`font-semibold text-sm sm:text-base flex-shrink-0 ${getAccuracyColor(accuracy)}`}>
                                {accuracy.toFixed(1)}%
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-3 sm:gap-4 text-xs sm:text-sm">
                              <span className="flex items-center gap-1.5 text-green-700">
                                <span className="w-2 h-2 bg-green-500 rounded-full" />
                                {data.correct.length} correct
                              </span>
                              <span className="flex items-center gap-1.5 text-red-700">
                                <span className="w-2 h-2 bg-red-500 rounded-full" />
                                {data.incorrect.length} incorrect
                              </span>
                              <span className="flex items-center gap-1.5 text-amber-700">
                                <span className="w-2 h-2 bg-amber-500 rounded-full" />
                                {data.unanswered.length} skipped
                              </span>
                              <span className="flex items-center gap-1.5 text-neutral-600">
                                <Clock className="w-3 h-3" />
                                {Math.floor(data.timeSpent / 60)}m {data.timeSpent % 60}s
                              </span>
                            </div>
                          </div>
                          <ChevronDown className={`w-5 h-5 text-neutral-400 flex-shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 sm:px-6 pb-4 sm:pb-6 border-t border-neutral-200">
                          <div className="pt-4 sm:pt-6 space-y-4 sm:space-y-6">
                            {/* Correct Questions */}
                            {data.correct.length > 0 && (
                              <QuestionSection
                                title="Correct Answers"
                                questions={data.correct}
                                type="correct"
                                icon={CheckCircle}
                                bgColor="bg-green-50"
                                borderColor="border-green-200"
                                textColor="text-green-700"
                              />
                            )}

                            {/* Incorrect Questions */}
                            {data.incorrect.length > 0 && (
                              <QuestionSection
                                title="Incorrect Answers"
                                questions={data.incorrect}
                                type="incorrect"
                                icon={XCircle}
                                bgColor="bg-red-50"
                                borderColor="border-red-200"
                                textColor="text-red-700"
                              />
                            )}

                            {/* Unanswered Questions */}
                            {data.unanswered.length > 0 && (
                              <QuestionSection
                                title="Skipped Questions"
                                questions={data.unanswered}
                                type="unanswered"
                                icon={AlertCircle}
                                bgColor="bg-yellow-50"
                                borderColor="border-yellow-200"
                                textColor="text-yellow-700"
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
        </div>
      </MathJaxContext>
    </div>
  );
}

// Question Section Component — memoized; question/options/solution wrapped in MathJax for LaTeX
const QuestionSection = React.memo(function QuestionSection({ title, questions, type, icon: Icon, bgColor, borderColor, textColor }) {
  const getOptionHtml = useCallback((q, option) => {
    const key = `options_${option}`;
    if (q[key]) return q[key];
    if (q.options && typeof q.options[option] !== 'undefined') return q.options[option];
    return '';
  }, []);

  return (
    <div>
      <div className="flex items-center gap-2 mb-3 sm:mb-4">
        <div className={`w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 ${bgColor}`}>
          <Icon className="w-4 h-4 text-current" />
        </div>
        <h4 className={`font-semibold text-sm sm:text-base ${textColor}`}>{title}</h4>
      </div>
      <div className="space-y-3 sm:space-y-4">
        {questions.map((q, index) => {
          const questionHtml = q.questionText || q.question || '';
          const explanationHtml = q.solutionText || q.solutiontext || q.solution || '';
          return (
            <div key={q.question_order ?? index} className={`${bgColor} p-3 sm:p-4 rounded-lg border ${borderColor}`}>
              <div className="flex flex-wrap items-center gap-2 mb-2 sm:mb-3">
                <span className={`${bgColor.replace('50', '100')} ${textColor} px-2 py-0.5 rounded-full text-xs font-bold`}>
                  Q{q.question_order}
                </span>
                <span className="bg-neutral-100 text-neutral-700 px-2 py-0.5 rounded-full text-xs">
                  {q.difficulty}
                </span>
                <span className="ml-auto text-xs text-neutral-600 font-medium">
                  {type === 'correct' ? '✓' : type === 'incorrect' ? '✗' : '—'} {q.timeSpent}s
                </span>
              </div>
              <MathHtml html={questionHtml} className="mb-2 sm:mb-3 text-neutral-800 text-sm sm:text-base prose prose-neutral max-w-none" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2 sm:mb-3 text-xs sm:text-sm">
                {['A', 'B', 'C', 'D'].map((opt) => {
                  const optHtml = getOptionHtml(q, opt) || '—';
                  return (
                    <div key={opt} className="p-2 bg-white rounded border border-neutral-200">
                      <strong>{opt}:</strong>{' '}
                      <MathHtml html={optHtml} as="span" />
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-4 text-xs sm:text-sm">
                {type === 'incorrect' && (
                  <>
                    <span className="text-red-700 font-semibold">Your: {q.userAnswer}</span>
                    <span className="text-green-700 font-semibold">Correct: {q.correctAnswer || '—'}</span>
                  </>
                )}
                {type === 'correct' && (
                  <>
                    <span className="text-green-700 font-semibold">Your answer: {q.userAnswer || '—'}</span>
                    <span className="text-neutral-700 font-semibold">Correct option: {q.correctAnswer || '—'}</span>
                  </>
                )}
                {type === 'unanswered' && <span className="text-green-700 font-semibold">Correct: {q.correctAnswer || '—'}</span>}
              </div>

              {explanationHtml && (
                <div className="mt-3 sm:mt-4 border-t border-neutral-200 pt-3">
                  <p className="text-xs sm:text-sm font-semibold text-neutral-700 mb-2">
                    Solution / Explanation
                  </p>
                  <MathHtml
                    html={explanationHtml}
                    className="text-neutral-800 text-sm sm:text-base overflow-x-auto"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});