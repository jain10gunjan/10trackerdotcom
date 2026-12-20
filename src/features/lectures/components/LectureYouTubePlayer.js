'use client';

import { useEffect } from 'react';
import { useYouTubeProgress } from '@/features/og-trackers/hooks/useYouTubeProgress';
import { LECTURE_COMPLETE_PERCENT } from '@/features/lectures/lib/lectureSlug';

export default function LectureYouTubePlayer({
  videoId,
  resourceId,
  initialPercent = 0,
  startSeconds = 0,
  trackProgress = true,
  signedIn = false,
  onMilestone,
  onDuration,
  onPercent,
}) {
  const { mountId, ready, percent, error, videoId: resolvedId, duration } = useYouTubeProgress({
    videoId,
    resourceId,
    initialPercent,
    startSeconds,
    trackProgress: Boolean(trackProgress && resourceId),
    onMilestone,
    persistUrl: '/api/lectures/progress',
    persistBeaconUrl: null,
    playerVars: {
      controls: 1,
      fs: 1,
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      iv_load_policy: 3,
      cc_load_policy: 0,
    },
  });

  useEffect(() => {
    if (duration > 0) onDuration?.(duration);
  }, [duration, onDuration]);

  useEffect(() => {
    onPercent?.(percent);
  }, [percent, onPercent]);

  if (!videoId) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-none bg-neutral-950 text-sm text-neutral-400 lg:rounded-2xl">
        No video configured.
      </div>
    );
  }

  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden bg-black shadow-sm lg:rounded-2xl lg:border lg:border-neutral-800 [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full">
        <div id={mountId} className="absolute inset-0 h-full w-full" />
        {!ready && !error ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black text-sm text-neutral-400">
            Loading player…
          </div>
        ) : null}
        {error ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black px-4 text-center text-sm text-red-300">
            {error}
            {resolvedId ? (
              <span className="mt-1 block text-xs text-neutral-500">ID: {resolvedId}</span>
            ) : null}
          </div>
        ) : null}
      </div>

      {trackProgress && resourceId ? (
        <div className="h-1 w-full overflow-hidden bg-neutral-200 lg:rounded-b-2xl">
          <div
            className="h-full bg-red-600 transition-all duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}

      <div className="sr-only">
        {trackProgress && resourceId
          ? `Watch progress ${percent}%${percent >= LECTURE_COMPLETE_PERCENT ? ', marked complete' : ''}`
          : signedIn
            ? 'Watching this video does not change lecture progress until you choose it as your tracked resource.'
            : 'Sign in and choose a lecture resource to save watch progress.'}
      </div>
    </div>
  );
}
