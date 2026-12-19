'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useInView } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  Flame,
  Route,
} from 'lucide-react';
import { SHOW_OG_TRACKERS } from '@/lib/siteNav';
import {
  STUDENT_BRAND,
  easeOut,
  useStudentMotion,
} from '@/features/dashboard/lib/studentHomeBrand';

function humanize(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (!text.includes('-') && !text.includes('_')) return text;
  return text
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function nextStep(continueOptions, examName, practiceHref) {
  const mock = continueOptions?.mock;
  const practice = continueOptions?.practice;
  const fallback = continueOptions?.fallback;
  if (mock?.href) {
    return {
      title: humanize(mock.subject) || 'Mock in progress',
      detail: mock.description || 'Resume the mock you already started.',
      href: mock.href,
      cta: 'Resume mock',
    };
  }
  if (practice?.href) {
    return {
      title: humanize(practice.topic || practice.subject) || 'Continue practice',
      detail: practice.description || 'Pick up the topic you left open.',
      href: practice.href,
      cta: 'Continue',
    };
  }
  if (fallback?.href) {
    return {
      title: humanize(fallback.subject) || `Start ${examName || 'practice'}`,
      detail: fallback.description || 'Open a topic and begin.',
      href: fallback.href,
      cta: 'Start',
    };
  }
  return {
    title: examName ? `${examName} practice` : 'Start practice',
    detail: 'Pick a topic. Progress stays on this home.',
    href: practiceHref || '/exams',
    cta: 'Open practice',
  };
}

function buildScenes({
  examName,
  streakDays,
  questionsDone,
  mocksDone,
  continueOptions,
  practiceHref,
  mockHref,
  motdTitle,
}) {
  const next = nextStep(continueOptions, examName, practiceHref);
  const scenes = [
    {
      id: 'next',
      label: 'Next',
      icon: BookOpen,
      eyebrow: 'Continue',
      title: next.title,
      detail: next.detail,
      href: next.href,
      cta: next.cta,
      stat: null,
    },
    {
      id: 'mocks',
      label: 'Mocks',
      icon: ClipboardList,
      eyebrow: examName || 'Mocks',
      title: motdTitle || 'Timed mock tests',
      detail: mocksDone
        ? `${mocksDone.toLocaleString()} mock${mocksDone === 1 ? '' : 's'} finished for this exam.`
        : 'Full papers and topic mocks, timed like the real test.',
      href: mockHref || '/exams',
      cta: 'Open mocks',
      stat: mocksDone || null,
    },
    {
      id: 'streak',
      label: 'Streak',
      icon: Flame,
      eyebrow: 'Habit',
      title: streakDays > 0 ? `${streakDays}-day streak` : 'Start a streak',
      detail:
        questionsDone > 0
          ? `${questionsDone.toLocaleString()} questions already practiced.`
          : 'Answer a set today and the streak starts here.',
      href: practiceHref || '/exams',
      cta: 'Practice',
      stat: streakDays || null,
    },
  ];
  if (SHOW_OG_TRACKERS) {
    scenes.push({
      id: 'paths',
      label: 'Paths',
      icon: Route,
      eyebrow: 'OG Trackers',
      title: 'Your subject playlists',
      detail: 'Watch the playlist you enrolled in and mark each lecture.',
      href: '/og-trackers',
      cta: 'Open trackers',
      stat: null,
    });
  }
  return scenes;
}

export function signedInHooks({ examName, streakDays, hasContinue }) {
  const hooks = [
    examName || 'your exam',
    hasContinue ? 'where you left off' : 'a topic to start',
    streakDays > 0 ? `${streakDays}-day streak` : 'a streak you can start',
    'timed mocks',
  ];
  return hooks;
}

export function RotatingPersonalHook({ hooks, animate }) {
  const [index, setIndex] = useState(0);
  const spacer = hooks.reduce((a, b) => (b.length > a.length ? b : a), '');

  useEffect(() => {
    if (!animate || hooks.length < 2) return undefined;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % hooks.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, [animate, hooks.length]);

  return (
    <span className="relative inline-grid max-w-full justify-items-start overflow-hidden align-bottom leading-[1.25]">
      <span
        className="invisible col-start-1 row-start-1 max-w-full whitespace-normal break-words sm:whitespace-nowrap sm:break-normal"
        aria-hidden
      >
        {spacer}
      </span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={hooks[index]}
          initial={animate ? { y: '90%', opacity: 0 } : false}
          animate={{ y: 0, opacity: 1 }}
          exit={animate ? { y: '-90%', opacity: 0 } : undefined}
          transition={{ duration: 0.32, ease: easeOut }}
          className="col-start-1 row-start-1 max-w-full whitespace-normal break-words font-semibold sm:whitespace-nowrap sm:break-normal"
          style={{ color: STUDENT_BRAND.blue }}
        >
          {hooks[index]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export default function StudentHomeShowcase({
  examName,
  streakDays = 0,
  questionsDone = 0,
  mocksDone = 0,
  continueOptions,
  practiceHref,
  mockHref,
  motdTitle,
}) {
  const { animate } = useStudentMotion();
  const rootRef = useRef(null);
  const inView = useInView(rootRef, { amount: 0.35, once: false });
  const run = animate && inView;
  const scenes = buildScenes({
    examName,
    streakDays,
    questionsDone,
    mocksDone,
    continueOptions,
    practiceHref,
    mockHref,
    motdTitle,
  });
  const [index, setIndex] = useState(0);
  const scene = scenes[index] || scenes[0];
  const Icon = scene.icon;

  useEffect(() => {
    if (!run) return undefined;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % scenes.length);
    }, 4200);
    return () => window.clearInterval(id);
  }, [run, scenes.length]);

  return (
    <div ref={rootRef} className="relative">
      <div className="relative flex min-h-[320px] flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-[0_24px_60px_-28px_rgba(15,23,42,0.28)] sm:min-h-[380px] sm:rounded-[1.75rem]">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'linear-gradient(to right, #e5e7eb 1px, transparent 1px), linear-gradient(to bottom, #e5e7eb 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full opacity-50 blur-3xl"
          style={{ backgroundColor: STUDENT_BRAND.soft }}
          aria-hidden
        />

        <div className="relative z-10 flex gap-1 overflow-x-auto border-b border-neutral-100 bg-neutral-50/90 px-2 py-2">
          {scenes.map((item, i) => {
            const TabIcon = item.icon;
            const active = i === index;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setIndex(i)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                  active ? 'text-[#1e2f6b]' : 'text-neutral-500 hover:text-neutral-800'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="student-hero-pill"
                    className="absolute inset-0 rounded-lg border border-[#3F5EB9]/25 bg-white shadow-sm"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  />
                ) : null}
                <TabIcon
                  className="relative h-3.5 w-3.5"
                  style={{ color: active ? STUDENT_BRAND.blue : '#a3a3a3' }}
                />
                <span className="relative">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative z-10 flex flex-1 flex-col p-4 sm:p-6">
          <p
            className="text-[10px] font-semibold uppercase tracking-[0.16em]"
            style={{ color: STUDENT_BRAND.blue }}
          >
            {scene.eyebrow}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={scene.id}
              initial={run ? { opacity: 0, y: 12 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={run ? { opacity: 0, y: -8 } : undefined}
              transition={{ duration: 0.32, ease: easeOut }}
              className="mt-2 flex flex-1 flex-col"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg font-bold tracking-tight text-neutral-950 sm:text-xl">
                  {scene.title}
                </h3>
                <span
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: STUDENT_BRAND.blue }}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
              </div>
              {scene.stat != null ? (
                <p
                  className="mt-3 text-4xl font-black tabular-nums leading-none"
                  style={{ color: STUDENT_BRAND.blue }}
                >
                  {scene.stat}
                </p>
              ) : null}
              <p className="mt-3 max-w-md text-sm leading-relaxed text-neutral-600">{scene.detail}</p>
              <Link
                href={scene.href}
                className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-6 text-sm font-semibold text-[#3F5EB9]"
              >
                {scene.cta}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </motion.div>
          </AnimatePresence>

          <div className="mt-4 flex items-center gap-1.5">
            {scenes.map((item, i) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.title}
                onClick={() => setIndex(i)}
                className="h-1 rounded-full transition-all duration-300"
                style={{
                  width: i === index ? 22 : 6,
                  backgroundColor: i === index ? STUDENT_BRAND.blue : '#D4D4D8',
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
