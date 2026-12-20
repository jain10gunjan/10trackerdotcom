'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { VIDEO_MILESTONES } from '@/features/og-trackers/lib/constants';
import { extractYouTubeVideoId } from '@/features/og-trackers/lib/youtubeId';

let ytApiPromise = null;

function loadYouTubeApi() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('SSR'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const done = () => {
      if (window.YT?.Player) resolve(window.YT);
    };

    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prev?.();
      } catch {
        /* ignore */
      }
      done();
    };

    if (!document.querySelector('script[data-og-yt-api]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.dataset.ogYtApi = '1';
      tag.onerror = () => reject(new Error('Failed to load YouTube API'));
      document.head.appendChild(tag);
    }

    // Script may already be loaded / callback already fired
    let tries = 0;
    const poll = setInterval(() => {
      tries += 1;
      if (window.YT?.Player) {
        clearInterval(poll);
        done();
      } else if (tries > 100) {
        clearInterval(poll);
        reject(new Error('YouTube API timeout'));
      }
    }, 50);
  });

  return ytApiPromise;
}

/**
 * Milestone-based YouTube progress.
 * Interval only while PLAYING + tab visible. Never remounts on callback identity changes.
 */
export function useYouTubeProgress({
  videoId: videoIdRaw,
  resourceId,
  initialPercent = 0,
  startSeconds = 0,
  beaconToken = null,
  trackProgress = true,
  onMilestone,
  persistUrl = '/api/og-trackers/progress',
  persistBeaconUrl = '/api/og-trackers/progress/beacon',
  playerVars = null,
}) {
  const videoId = extractYouTubeVideoId(videoIdRaw);
  const reactId = useId().replace(/:/g, '');
  const mountId = `og-yt-${reactId}`;

  const playerRef = useRef(null);
  const intervalRef = useRef(null);
  const lastPercentRef = useRef(initialPercent);
  const milestonesHitRef = useRef(new Set());
  const playingRef = useRef(false);
  const onMilestoneRef = useRef(onMilestone);
  const beaconTokenRef = useRef(beaconToken);
  const trackProgressRef = useRef(trackProgress);
  const startSecondsRef = useRef(startSeconds);
  const initialPercentRef = useRef(initialPercent);
  const hasSoughtRef = useRef(false);
  const resumeTargetRef = useRef(0);
  const resumeCorrectedRef = useRef(false);
  startSecondsRef.current = startSeconds;
  initialPercentRef.current = initialPercent;

  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [percent, setPercent] = useState(initialPercent);
  const [duration, setDuration] = useState(0);

  const readDuration = useCallback((player) => {
    try {
      const next = Number(player?.getDuration?.() || 0);
      if (Number.isFinite(next) && next > 0) setDuration(next);
    } catch {
      /* player may not be ready */
    }
  }, []);

  useEffect(() => {
    onMilestoneRef.current = onMilestone;
  }, [onMilestone]);

  useEffect(() => {
    beaconTokenRef.current = beaconToken;
  }, [beaconToken]);

  useEffect(() => {
    trackProgressRef.current = trackProgress;
  }, [trackProgress]);

  useEffect(() => {
    lastPercentRef.current = Math.max(lastPercentRef.current, initialPercent || 0);
    setPercent((p) => Math.max(p, initialPercent || 0));
    // Seed milestones already passed so we don't re-fire
    for (const m of VIDEO_MILESTONES) {
      if (m <= (initialPercent || 0)) milestonesHitRef.current.add(m);
    }
  }, [initialPercent, videoId, resourceId]);

  const persist = useCallback(async (newPercent, useBeacon = false) => {
    if (!trackProgressRef.current || !resourceId) return;
    if (newPercent <= lastPercentRef.current) return;

    lastPercentRef.current = newPercent;
    setPercent(newPercent);

    const status = newPercent >= 90 ? 'COMPLETED' : 'IN_PROGRESS';
    onMilestoneRef.current?.({ percent: newPercent, status });

    if (
      useBeacon &&
      persistBeaconUrl &&
      typeof navigator !== 'undefined' &&
      navigator.sendBeacon
    ) {
      const payload = JSON.stringify({
        token: beaconTokenRef.current,
        resourceId,
        percentWatched: newPercent,
      });
      navigator.sendBeacon(
        persistBeaconUrl,
        new Blob([payload], { type: 'application/json' })
      );
      return;
    }

    try {
      await fetch(persistUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          resourceId,
          percentWatched: newPercent,
          status,
        }),
      });
    } catch (err) {
      console.error('useYouTubeProgress persist', err);
    }
  }, [resourceId, persistUrl, persistBeaconUrl]);

  const checkMilestones = useCallback(() => {
    const player = playerRef.current;
    if (!player?.getDuration || !player?.getCurrentTime) return;

    let duration = 0;
    let current = 0;
    try {
      duration = player.getDuration();
      current = player.getCurrentTime();
    } catch {
      return;
    }
    if (duration > 0) setDuration(duration);
    if (!duration || duration <= 0) return;

    const pct = Math.min(100, Math.floor((current / duration) * 100));

    for (const m of VIDEO_MILESTONES) {
      if (pct >= m && !milestonesHitRef.current.has(m) && m > lastPercentRef.current) {
        milestonesHitRef.current.add(m);
        persist(m, false);
      }
    }
  }, [persist]);

  const clearTick = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const startTick = useCallback(() => {
    clearTick();
    if (typeof document !== 'undefined' && document.hidden) return;
    intervalRef.current = setInterval(checkMilestones, 1500);
  }, [clearTick, checkMilestones]);

  const flushCurrent = useCallback(
    (useBeacon = true) => {
      const player = playerRef.current;
      if (!player?.getDuration || !player?.getCurrentTime) return;
      try {
        const duration = player.getDuration();
        if (!duration || duration <= 0) return;
        const pct = Math.min(100, Math.floor((player.getCurrentTime() / duration) * 100));
        if (pct > lastPercentRef.current) persist(pct, useBeacon);
      } catch {
        /* ignore */
      }
    },
    [persist]
  );

  useEffect(() => {
    hasSoughtRef.current = false;
    resumeTargetRef.current = 0;
    resumeCorrectedRef.current = false;

    if (!videoId) {
      setError(videoIdRaw ? 'Invalid YouTube video ID or URL' : 'No video configured');
      setReady(false);
      setDuration(0);
      return undefined;
    }

    setError(null);
    setReady(false);
    setDuration(0);
    let cancelled = false;
    const pendingSeekTimers = [];
    const clearPendingSeek = () => {
      while (pendingSeekTimers.length) {
        clearTimeout(pendingSeekTimers.pop());
      }
    };

    // One seek per video. Reads startSeconds / initialPercent from refs so later
    // progress updates do not recreate the player or seek again.
    const rememberTarget = (player) => {
      if (resumeTargetRef.current > 0) return resumeTargetRef.current;
      const start = Number(startSecondsRef.current) || 0;
      if (start > 0) {
        resumeTargetRef.current = start;
        return start;
      }
      const pct = Number(initialPercentRef.current) || 0;
      if (!(pct >= 1 && pct <= 100)) return 0;
      let duration = 0;
      try {
        duration = player?.getDuration?.() || 0;
      } catch {
        duration = 0;
      }
      if (!duration) return 0;
      const seconds = Math.floor((duration * Math.min(pct, 99)) / 100);
      resumeTargetRef.current = seconds;
      return seconds;
    };

    const seekToTarget = (player, seconds) => {
      if (!player?.seekTo || !seconds || seconds <= 0) return;
      try {
        player.seekTo(seconds, true);
      } catch {
        /* ignore */
      }
    };

    const resumeFromSaved = (player) => {
      if (cancelled || hasSoughtRef.current || !player?.seekTo) return;

      const start = Number(startSecondsRef.current) || 0;
      if (start > 0) {
        hasSoughtRef.current = true;
        seekToTarget(player, rememberTarget(player));
        return;
      }

      const pct = Number(initialPercentRef.current) || 0;
      if (!(pct >= 1 && pct <= 100)) {
        hasSoughtRef.current = true;
        return;
      }

      hasSoughtRef.current = true;
      let attempts = 0;
      const seekWhenDurationKnown = () => {
        if (cancelled) return;
        const seconds = rememberTarget(player);
        if (seconds > 0) {
          seekToTarget(player, seconds);
          return;
        }
        attempts += 1;
        if (attempts >= 15) return;
        pendingSeekTimers.push(setTimeout(seekWhenDurationKnown, 250));
      };
      seekWhenDurationKnown();
    };

    // YouTube often ignores a seek made before the first play. Correct once.
    const correctResumeOnPlay = (player) => {
      if (cancelled || resumeCorrectedRef.current || !player?.getCurrentTime) return;
      const target = rememberTarget(player);
      if (!(target > 2)) return;
      resumeCorrectedRef.current = true;
      let current = 0;
      try {
        current = player.getCurrentTime() || 0;
      } catch {
        current = 0;
      }
      if (current + 2 < target) seekToTarget(player, target);
    };

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        const el = document.getElementById(mountId);
        if (!el) return;

        // Destroy previous if any
        try {
          playerRef.current?.destroy?.();
        } catch {
          /* ignore */
        }

        const startFloor = Math.floor(Number(startSecondsRef.current) || 0);

        const mountEl = document.getElementById(mountId);
        const box = mountEl?.parentElement;
        const startWidth = Math.max(1, Math.round(box?.clientWidth || mountEl?.clientWidth || 640));
        const startHeight = Math.max(1, Math.round(box?.clientHeight || mountEl?.clientHeight || 360));

        const fitPlayer = () => {
          const player = playerRef.current;
          const iframe = player?.getIframe?.();
          const host = iframe?.parentElement || box;
          if (!player?.setSize || !host) return;
          const width = Math.round(host.clientWidth);
          const height = Math.round(host.clientHeight);
          if (width > 0 && height > 0) {
            try {
              player.setSize(width, height);
            } catch {
              /* player may already be destroyed */
            }
          }
        };

        playerRef.current = new YT.Player(mountId, {
          videoId,
          width: startWidth,
          height: startHeight,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            controls: 1,
            fs: 1,
            origin: typeof window !== 'undefined' ? window.location.origin : undefined,
            ...(startFloor > 0 ? { start: startFloor } : {}),
            ...(playerVars && typeof playerVars === 'object' ? playerVars : {}),
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              setReady(true);
              fitPlayer();
              readDuration(event?.target);
              resumeFromSaved(event?.target);
              pendingSeekTimers.push(
                setTimeout(() => {
                  if (!cancelled) readDuration(event?.target);
                }, 400)
              );
            },
            onError: (event) => {
              if (!cancelled) {
                setError(`YouTube error ${event?.data || ''}`.trim());
              }
            },
            onStateChange: (event) => {
              const state = event.data;
              if (state === 1) {
                playingRef.current = true;
                correctResumeOnPlay(event?.target);
                startTick();
              } else {
                playingRef.current = false;
                clearTick();
                checkMilestones();
                if (state === 2 || state === 0) {
                  flushCurrent(true);
                }
              }
            },
          },
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load player');
      });

    const onVisibility = () => {
      if (document.hidden) {
        clearTick();
        flushCurrent(true);
      } else if (playingRef.current) {
        startTick();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);

    const host = document.getElementById(mountId)?.parentElement;
    const resizeObserver =
      host && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const player = playerRef.current;
            const iframe = player?.getIframe?.();
            const box = iframe?.parentElement || host;
            if (!player?.setSize || !box) return;
            const width = Math.round(box.clientWidth);
            const height = Math.round(box.clientHeight);
            if (width > 0 && height > 0) {
              try {
                player.setSize(width, height);
              } catch {
                /* ignore */
              }
            }
          })
        : null;
    if (host && resizeObserver) resizeObserver.observe(host);
    const onResize = () => {
      const player = playerRef.current;
      const iframe = player?.getIframe?.();
      const box = iframe?.parentElement || host;
      if (!player?.setSize || !box) return;
      const width = Math.round(box.clientWidth);
      const height = Math.round(box.clientHeight);
      if (width > 0 && height > 0) {
        try {
          player.setSize(width, height);
        } catch {
          /* ignore */
        }
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelled = true;
      clearPendingSeek();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      clearTick();
      flushCurrent(true);
      try {
        playerRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
    };
    // Intentionally only remount when video identity changes — not on callback churn,
    // startSeconds, or initialPercent. Resume seek reads those from refs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, mountId]);

  return { mountId, ready, percent, error, videoId, duration };
}
