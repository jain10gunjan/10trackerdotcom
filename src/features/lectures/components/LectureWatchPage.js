'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Play,
  Youtube,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import LectureYouTubePlayer from '@/features/lectures/components/LectureYouTubePlayer';
import LecturePickerModal from '@/features/lectures/components/LecturePickerModal';
import {
  LECTURE_COMPLETE_PERCENT,
  lectureItemKindForCategory,
  lectureItemSlug,
} from '@/features/lectures/lib/lectureSlug';
import {
  APP_GUTTER,
  APP_MOBILE_BOTTOM_CLEARANCE,
  APP_NAV_CONTENT_OFFSET,
  APP_NAV_HEIGHT,
} from '@/lib/appChrome';

function toTitle(value) {
  return String(value || '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (!total) return null;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

function youtubeThumb(videoId) {
  return videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : '';
}

function ResourceRow({
  resource,
  index,
  playing,
  tracked,
  liveDuration,
  onWatch,
}) {
  const duration = formatDuration(resource.durationSeconds || (playing ? liveDuration : 0));
  const percent = Math.max(0, Math.min(100, Number(resource.percentWatched) || 0));

  return (
    <button
      type="button"
      onClick={() => onWatch(resource.id)}
      aria-current={playing ? 'true' : undefined}
      className={`flex w-full items-start gap-3 px-3 py-3 text-left transition-colors ${
        playing ? 'bg-neutral-100' : 'hover:bg-neutral-50'
      }`}
    >
      <span className="relative mt-0.5 h-14 w-[5.75rem] shrink-0 overflow-hidden rounded-lg bg-neutral-200">
        {resource.youtubeVideoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={youtubeThumb(resource.youtubeVideoId)}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : null}
        {playing ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/35">
            <Play className="h-4 w-4 fill-white text-white" />
          </span>
        ) : (
          <span className="absolute left-1 top-1 rounded bg-black/75 px-1 text-[10px] font-semibold tabular-nums text-white">
            {index + 1}
          </span>
        )}
        {duration ? (
          <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[10px] font-semibold text-white">
            {duration}
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
          {resource.creatorName}
        </span>
        <span className="mt-0.5 line-clamp-2 text-sm font-medium text-neutral-900">
          {resource.title}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
          {playing ? <span className="font-semibold text-neutral-800">Now playing</span> : null}
          {tracked ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
              Tracking
            </span>
          ) : null}
          {percent > 0 ? <span className="tabular-nums">{percent}%</span> : null}
          {resource.isCompleted || percent >= LECTURE_COMPLETE_PERCENT ? (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              Done
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

export default function LectureWatchPage({ itemKind: itemKindProp, itemSlug: itemSlugProp }) {
  const params = useParams();
  const { user, setShowAuthModal } = useAuth();
  const category = params?.category;
  const subject = params?.subject;
  const itemKind = itemKindProp || lectureItemKindForCategory(category);
  const itemSlug = lectureItemSlug(itemSlugProp || params?.chaptername || params?.itemSlug);

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [watchingId, setWatchingId] = useState(null);
  const [liveDuration, setLiveDuration] = useState(0);
  const [livePercent, setLivePercent] = useState(0);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!category || !subject || !itemSlug) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        category,
        subject,
        itemKind,
        itemSlug,
      });
      const res = await fetch(`/api/lectures/item?${qs.toString()}`, { credentials: 'include' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load lecture');
      setItem(data.item);
      const chosen = data.item?.choiceResourceId;
      setWatchingId((prev) => prev || chosen || data.item?.resources?.[0]?.id || null);
    } catch (err) {
      setError(err.message);
      if (!silent) setItem(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [category, subject, itemKind, itemSlug]);

  useEffect(() => {
    load();
  }, [load]);

  const watching = useMemo(
    () => item?.resources?.find((resource) => resource.id === watchingId) || null,
    [item, watchingId]
  );
  const chosen = useMemo(
    () => item?.resources?.find((resource) => resource.id === item?.choiceResourceId) || null,
    [item]
  );
  const trackingThis = Boolean(user && watching && chosen && watching.id === chosen.id);
  const watchIndex = item?.resources?.findIndex((resource) => resource.id === watchingId) ?? -1;
  const previous = watchIndex > 0 ? item.resources[watchIndex - 1] : null;
  const next =
    watchIndex >= 0 && item?.resources && watchIndex < item.resources.length - 1
      ? item.resources[watchIndex + 1]
      : null;
  const trackedPercent = Math.max(0, Math.min(100, Number(chosen?.percentWatched) || 0));
  const watchingPercent = trackingThis
    ? Math.max(trackedPercent, Number(watching?.percentWatched) || 0, livePercent)
    : trackedPercent;
  const durationLabel = formatDuration(watching?.durationSeconds || liveDuration);
  const chapterTitle = toTitle(item?.itemTitle || itemSlug);

  const handleDuration = useCallback((seconds) => {
    setLiveDuration(Number(seconds) || 0);
  }, []);

  const handlePercent = useCallback((nextPercent) => {
    const value = Number(nextPercent);
    if (Number.isFinite(value)) setLivePercent(value);
  }, []);

  const handleMilestone = useCallback((update) => {
    const nextPercent = Number(update?.percent);
    if (Number.isFinite(nextPercent)) setLivePercent(nextPercent);
    load({ silent: true });
  }, [load]);

  useEffect(() => {
    setLiveDuration(0);
    setLivePercent(Number(watching?.percentWatched) || 0);
  }, [watching?.id, watching?.percentWatched]);

  const openPicker = () => {
    if (!user) {
      setShowAuthModal?.(true);
      return;
    }
    setPickerOpen(true);
  };

  const choose = async (resource) => {
    if (!user) {
      setShowAuthModal?.(true);
      return;
    }
    setSavingId(resource.id);
    setError(null);
    try {
      const res = await fetch('/api/lectures/choice', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          subject,
          itemKind,
          itemSlug,
          resourceId: resource.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not save choice');
      setPickerOpen(false);
      setWatchingId(resource.id);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const practiceHref =
    itemKind === 'topic'
      ? `/${category}/practice/${encodeURIComponent(item?.itemTitle || itemSlug)}`
      : `/${category}/${subject}/${itemSlug}/practice`;

  if (loading) {
    return (
      <div
        className="min-h-screen bg-neutral-50"
        style={{ paddingTop: APP_NAV_CONTENT_OFFSET, paddingBottom: APP_MOBILE_BOTTOM_CLEARANCE }}
      >
        <div className={`mx-auto max-w-7xl ${APP_GUTTER} pt-5 sm:pt-7`}>
          <div className="mb-5 h-4 w-40 animate-pulse rounded bg-neutral-200" />
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <div className="aspect-video animate-pulse rounded-2xl bg-neutral-200" />
              <div className="h-36 animate-pulse rounded-2xl bg-white" />
            </div>
            <div className="h-64 animate-pulse rounded-2xl bg-white" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-neutral-50"
      style={{
        paddingTop: APP_NAV_CONTENT_OFFSET,
        paddingBottom: APP_MOBILE_BOTTOM_CLEARANCE,
      }}
    >
      <div className={`mx-auto max-w-7xl ${APP_GUTTER} pt-5 sm:pt-7`}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/${category}/${subject}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-400 hover:text-neutral-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {toTitle(subject)}
            </Link>
            <p className="mt-3 text-sm font-medium text-neutral-900">{chapterTitle}</p>
            <p className="mt-0.5 text-xs text-neutral-500">
              {toTitle(category)} · {toTitle(subject)}
            </p>
          </div>
          {chosen ? (
            <p className="shrink-0 text-right">
              <span className="block text-[11px] font-medium text-neutral-500">Lecture</span>
              <span className="text-sm font-semibold tabular-nums text-red-600">{trackedPercent}%</span>
            </p>
          ) : null}
        </div>

        {error ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {!item?.resources?.length ? (
          <div className="rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-12 text-center text-sm text-neutral-600">
            No lectures published for this {itemKind} yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
            <div className="min-w-0 space-y-4 lg:col-span-2">
              <div
                className="sticky z-20 -mx-4 bg-black sm:-mx-6 lg:static lg:mx-0 lg:bg-transparent"
                style={{ top: APP_NAV_HEIGHT }}
              >
                <LectureYouTubePlayer
                  key={`${watching?.id || 'none'}-${watching?.youtubeVideoId || 'none'}`}
                  videoId={watching?.youtubeVideoId}
                  resourceId={watching?.id || null}
                  initialPercent={trackingThis ? watching.percentWatched : 0}
                  startSeconds={trackingThis ? watching.resumeSeconds : 0}
                  trackProgress={trackingThis}
                  signedIn={Boolean(user)}
                  onDuration={handleDuration}
                  onPercent={handlePercent}
                  onMilestone={handleMilestone}
                />
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-white px-4 py-4 shadow-sm sm:px-5 sm:py-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  {chapterTitle}
                </p>
                <h1 className="mt-1 text-xl font-semibold tracking-tight text-neutral-900 sm:text-2xl">
                  {watching?.title || chapterTitle}
                </h1>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-neutral-500">
                  <span className="inline-flex items-center gap-1 font-medium text-neutral-800">
                    <Youtube className="h-4 w-4 text-red-600" />
                    {watching?.creatorName || 'Lecture'}
                  </span>
                  {watchIndex >= 0 ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">
                        {watchIndex + 1} / {item.resources.length}
                      </span>
                    </>
                  ) : null}
                  {durationLabel ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">{durationLabel}</span>
                    </>
                  ) : null}
                  {trackingThis ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">{watchingPercent}%</span>
                    </>
                  ) : null}
                  {trackingThis && watchingPercent >= LECTURE_COMPLETE_PERCENT ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Completed
                      </span>
                    </>
                  ) : null}
                </p>

                <p className="mt-3 text-sm leading-relaxed text-neutral-600">
                  {chosen
                    ? trackingThis
                      ? `Tracking ${chosen.creatorName}. Watch progress on this video updates ${chapterTitle}.`
                      : `Tracking ${chosen.creatorName}. This video is not your tracked resource, so watching it does not change lecture progress.`
                    : user
                      ? 'Choose a resource to track lecture progress. You can still watch the other videos.'
                      : 'Sign in and choose a lecture resource to save watch progress. You can still watch now.'}
                </p>

                {chosen ? (
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs text-neutral-500">
                      <span>Tracked lecture progress</span>
                      <span className="font-semibold tabular-nums text-neutral-800">{trackedPercent}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full rounded-full bg-red-500 transition-all duration-300"
                        style={{ width: `${trackedPercent}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={openPicker}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    <Youtube className="h-3.5 w-3.5" />
                    {chosen ? 'Change resource' : user ? 'Choose resource' : 'Sign in to track'}
                  </button>
                  <Link
                    href={practiceHref}
                    className="inline-flex items-center rounded-xl bg-neutral-900 px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-700"
                  >
                    Start practice →
                  </Link>
                  {watching?.youtubeUrl ? (
                    <a
                      href={watching.youtubeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                    >
                      Open on YouTube
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!previous}
                  onClick={() => previous && setWatchingId(previous.id)}
                  className="flex min-w-0 items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-3 py-3 text-left text-sm shadow-sm transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-400 disabled:shadow-none"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] opacity-80">
                      Previous
                    </span>
                    <span className="mt-0.5 block truncate text-sm font-medium">
                      {previous?.title || 'No previous lecture'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!next}
                  onClick={() => next && setWatchingId(next.id)}
                  className="flex min-w-0 items-center gap-2 rounded-2xl border border-transparent bg-neutral-900 px-3 py-3 text-left text-sm text-white shadow-sm transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:border-neutral-200 disabled:bg-neutral-100 disabled:text-neutral-400 disabled:shadow-none"
                >
                  <span className="min-w-0 flex-1 text-right">
                    <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] opacity-80">
                      Next
                    </span>
                    <span className="mt-0.5 block truncate text-sm font-medium">
                      {next?.title || 'No next lecture'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </button>
              </div>
            </div>

            <aside
              className="min-w-0 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm lg:sticky lg:self-start"
              style={{ top: `calc(${APP_NAV_CONTENT_OFFSET} + 0.75rem)` }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-neutral-900">Course content</p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {item.resources.length} lecture{item.resources.length === 1 ? '' : 's'}
                    {chosen ? ` · tracking ${chosen.creatorName}` : ' · choose one to track'}
                  </p>
                </div>
              </div>
              <div className="divide-y divide-neutral-100 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto">
                {item.resources.map((resource, index) => (
                  <ResourceRow
                    key={resource.id}
                    resource={resource}
                    index={index}
                    playing={watchingId === resource.id}
                    tracked={item.choiceResourceId === resource.id}
                    liveDuration={liveDuration}
                    onWatch={setWatchingId}
                  />
                ))}
              </div>
            </aside>
          </div>
        )}
      </div>

      <LecturePickerModal
        open={pickerOpen}
        title={chapterTitle}
        resources={item?.resources || []}
        choiceResourceId={item?.choiceResourceId}
        savingId={savingId}
        onClose={() => setPickerOpen(false)}
        onChoose={choose}
      />
    </div>
  );
}
