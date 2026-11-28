'use client';

import Link from 'next/link';
import { ArrowRight, CircleDashed } from 'lucide-react';
import { GUEST_BRAND } from '@/features/guest/components/guestMotion';
import { HubIcon } from '@/features/og-trackers/components/hub/iconMap';

export default function OgChapterCard({ chapter, examSlug }) {
  const playlistCount = Number(chapter.playlistCount) || (chapter.path ? 1 : 0);
  const live = chapter.status === 'live' && playlistCount > 0;
  const percent = Math.max(0, Math.min(100, Number(chapter.path?.percent) || 0));
  const href =
    live && examSlug
      ? `/og-trackers/exam/${examSlug}/${chapter.slug}`
      : null;

  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              live ? 'text-white' : 'bg-neutral-100 text-neutral-500'
            }`}
            style={live ? { backgroundColor: GUEST_BRAND.blue } : undefined}
          >
            <HubIcon name={chapter.icon} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
              Subject
            </p>
            <h3 className="mt-0.5 text-base font-bold leading-snug tracking-tight text-neutral-950 sm:text-lg">
              {chapter.title}
            </h3>
          </div>
        </div>
        {live ? (
          <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">
            {playlistCount} playlist{playlistCount === 1 ? '' : 's'}
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-2 py-1 text-[10px] font-semibold text-neutral-600">
            <CircleDashed className="h-3 w-3" />
            Soon
          </span>
        )}
      </div>

      {chapter.description ? (
        <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-neutral-600">
          {chapter.description}
        </p>
      ) : null}

      <div className="mt-auto pt-5">
        {live ? (
          <>
            <div className="mb-1.5 flex justify-between text-xs text-neutral-500">
              <span className="tabular-nums">
                {chapter.path?.totalResources || 0} videos
                {chapter.path?.completedResources > 0
                  ? ` · ${chapter.path.completedResources} done`
                  : ''}
              </span>
              <span className="font-semibold tabular-nums text-neutral-800">{percent}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(percent, percent === 0 ? 3 : percent)}%`,
                  backgroundColor: GUEST_BRAND.blue,
                }}
              />
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-900 transition-colors group-hover:text-[#3F5EB9]">
              {percent > 0 ? 'Continue / switch playlist' : 'Choose a playlist'}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </>
        ) : (
          <p className="text-sm text-neutral-500">
            Creator playlists will show up here once added.
          </p>
        )}
      </div>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        data-gsap-item
        className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.28)] transition-colors hover:border-[#3F5EB9]/40 sm:p-6"
      >
        {inner}
      </Link>
    );
  }

  return (
    <div
      data-gsap-item
      className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-dashed border-neutral-200 bg-white/80 p-5 sm:p-6"
    >
      {inner}
    </div>
  );
}
