'use client';

import { motion } from 'framer-motion';
import DashboardContinueCard from '@/features/dashboard/components/DashboardContinueCard';
import HomeBone from '@/features/dashboard/components/studentHome/HomeBone';
import StudentHomeShowcase, {
  RotatingPersonalHook,
  signedInHooks,
} from '@/features/dashboard/components/studentHome/StudentHomeShowcase';
import {
  STUDENT_BRAND,
  easeOut,
  useStudentMotion,
} from '@/features/dashboard/lib/studentHomeBrand';

function greetingForHour() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function ExamSwitcher({ exams, activeSlug, onChange, disabled }) {
  if (!exams?.length) return null;

  return (
    <div
      className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="tablist"
      aria-label="Exam you are studying"
    >
      {exams.map((exam) => {
        const active = exam.slug === activeSlug;
        return (
          <button
            key={exam.slug}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled || active}
            onClick={() => onChange(exam.slug)}
            className={`min-h-10 shrink-0 rounded-full px-3.5 text-left text-xs font-semibold leading-snug transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F5EB9] sm:text-sm ${
              active
                ? 'bg-neutral-900 text-white shadow-sm'
                : 'border border-neutral-200 bg-white text-neutral-800 hover:border-[#3F5EB9]/35 hover:bg-[#E8EDF8]/70 disabled:opacity-50'
            }`}
          >
            {exam.name}
          </button>
        );
      })}
    </div>
  );
}

function HeroSkeleton() {
  return (
    <div
      className="space-y-3 overflow-hidden rounded-2xl border border-neutral-200/90 bg-white/95 p-5 shadow-sm sm:p-6"
      aria-hidden
    >
      <HomeBone className="h-3 w-24" />
      <HomeBone className="h-8 w-52 max-w-full" />
      <HomeBone className="h-4 w-64 max-w-full" />
      <HomeBone className="h-36 w-full rounded-2xl" />
    </div>
  );
}

export default function StudentHomeHero({
  firstName,
  examName,
  examSlug,
  examsPreparing = [],
  showExamSwitcher = false,
  onExamChange,
  switchingExam = false,
  limitedMode = false,
  loading = false,
  continueOptions,
  practiceHref,
  mockHref,
  topicMocksHref,
  dailyHref = '/exams',
  topicMockCount = 0,
  hasContinue = false,
  streakDays = 0,
  questionsDone = 0,
  mocksDone = 0,
  motdTitle = '',
  topSlot = null,
}) {
  const { animate } = useStudentMotion();
  const hooks = signedInHooks({ examName, streakDays, hasContinue });
  const enter = (delay = 0) =>
    animate
      ? {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.5, delay, ease: easeOut },
        }
      : { initial: false, animate: { opacity: 1, y: 0 } };
  const studyLinks =
    !limitedMode && examSlug
      ? [
          { href: practiceHref, label: 'Practice' },
          { href: dailyHref, label: 'Daily set' },
          { href: mockHref, label: 'Mocks' },
          {
            href: topicMocksHref,
            label: topicMockCount > 0 ? `Topic mocks (${topicMockCount})` : 'Topic mocks',
          },
        ].filter((link) => link.href)
      : [];

  return (
    <header>
      {topSlot ? <div className="mb-5 space-y-3 sm:mb-6">{topSlot}</div> : null}

      {loading ? (
        <HeroSkeleton />
      ) : (
        <div className="grid grid-cols-1 items-center gap-7 md:grid-cols-12 md:gap-8">
          <div className="flex flex-col items-start text-left md:col-span-5">
            <motion.span
              {...enter(0)}
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
              style={{
                borderColor: `${STUDENT_BRAND.blue}33`,
                backgroundColor: STUDENT_BRAND.soft,
                color: '#1e2f6b',
              }}
              suppressHydrationWarning
            >
              {greetingForHour()}, {firstName}
              {!limitedMode && streakDays > 0 ? ` · ${streakDays}-day streak` : ''}
            </motion.span>

            {!limitedMode ? (
              <motion.div {...enter(0.06)} className="mt-3 w-full sm:mt-4">
                <p
                  className="text-[11px] font-semibold uppercase tracking-[0.16em]"
                  style={{ color: STUDENT_BRAND.blue }}
                >
                  Studying
                </p>
                <h1 className="mt-1.5 text-2xl font-bold leading-tight tracking-tight text-neutral-950 sm:mt-2 sm:text-3xl">
                  <span className="block">{examName || 'Choose an exam'}</span>
                  <span className="mt-1.5 block text-base font-semibold leading-snug sm:mt-1 sm:text-2xl">
                    <RotatingPersonalHook hooks={hooks} animate={animate} />
                  </span>
                  {switchingExam ? (
                    <span className="mt-1 block text-sm font-medium text-neutral-500">Switching…</span>
                  ) : null}
                </h1>
              </motion.div>
            ) : (
              <motion.div {...enter(0.06)} className="mt-3 w-full sm:mt-4">
                <h1 className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl">
                  Finish your profile
                </h1>
                <p className="mt-2 max-w-xl text-sm text-neutral-600">
                  Add your exam focus so practice and mocks match what you are studying.
                </p>
              </motion.div>
            )}

            {showExamSwitcher ? (
              <motion.div {...enter(0.1)} className="mt-3 w-full sm:mt-4">
                <ExamSwitcher
                  exams={examsPreparing}
                  activeSlug={examSlug}
                  onChange={onExamChange}
                  disabled={switchingExam}
                />
              </motion.div>
            ) : null}

            <motion.div
              {...enter(0.14)}
              className="mt-5 w-full"
              aria-busy={switchingExam || undefined}
              aria-label={hasContinue ? 'Continue your session' : 'Start a session'}
            >
              <DashboardContinueCard
                continueOptions={continueOptions}
                loading={false}
                emptyHref={practiceHref}
                emptyLabel={examName ? `Start ${examName} practice` : 'Browse exams'}
                links={studyLinks}
                emphasis={limitedMode ? 'quiet' : 'primary'}
              />
            </motion.div>
          </div>

          {!limitedMode ? (
            <motion.div className="mx-auto w-full max-w-xl md:col-span-7 md:max-w-none" {...enter(0.12)}>
              <StudentHomeShowcase
                examName={examName}
                streakDays={streakDays}
                questionsDone={questionsDone}
                mocksDone={mocksDone}
                continueOptions={continueOptions}
                practiceHref={practiceHref}
                mockHref={mockHref}
                motdTitle={motdTitle}
              />
            </motion.div>
          ) : null}
        </div>
      )}
    </header>
  );
}
