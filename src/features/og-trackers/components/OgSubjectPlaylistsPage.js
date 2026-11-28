'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Youtube,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import OgBreadcrumbs from '@/features/og-trackers/components/hub/OgBreadcrumbs';
import { HubIcon } from '@/features/og-trackers/components/hub/iconMap';
import { GUEST_BRAND } from '@/features/guest/components/guestMotion';
import { APP_GUTTER, APP_NAV_CONTENT_OFFSET } from '@/lib/appChrome';

export default function OgSubjectPlaylistsPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const examSlug = params?.slug;
  const subjectSlug = params?.subjectSlug;

  const [exam, setExam] = useState(null);
  const [subject, setSubject] = useState(null);
  const [playlists, setPlaylists] = useState([]);
  const [activePathId, setActivePathId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [enrollingId, setEnrollingId] = useState(null);

  const load = useCallback(async () => {
    if (!examSlug || !subjectSlug) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/og-trackers/exams/${examSlug}/subjects/${subjectSlug}`,
        { credentials: 'include' }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to load subject');
      }
      setExam(data.exam);
      setSubject(data.subject);
      setPlaylists(data.playlists || []);
      setActivePathId(data.activePathId || null);
    } catch (err) {
      setError(err.message);
      setExam(null);
      setSubject(null);
      setPlaylists([]);
    } finally {
      setLoading(false);
    }
  }, [examSlug, subjectSlug]);

  useEffect(() => {
    load();
  }, [load]);

  const enroll = async (playlist) => {
    if (!user) {
      router.push(
        `/sign-in?redirect=${encodeURIComponent(
          `/og-trackers/exam/${examSlug}/${subjectSlug}`
        )}`
      );
      return;
    }
    setEnrollingId(playlist.pathId);
    setError(null);
    try {
      const res = await fetch('/api/og-trackers/enroll', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pathId: playlist.pathId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not add playlist');
      }
      setActivePathId(playlist.pathId);
      setPlaylists((prev) =>
        prev.map((item) => ({
          ...item,
          isActive: item.pathId === playlist.pathId,
        }))
      );
      router.push(`/og-trackers/${playlist.slug}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnrollingId(null);
    }
  };

  return (
    <div
      className="min-h-screen bg-neutral-50 text-neutral-900"
      style={{
        fontFamily:
          'var(--font-geist-sans), ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif',
      }}
    >
      <section
        className="relative overflow-hidden"
        style={{ paddingTop: APP_NAV_CONTENT_OFFSET }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `
              radial-gradient(ellipse 70% 50% at 90% 8%, ${GUEST_BRAND.soft} 0%, transparent 55%),
              linear-gradient(180deg, #F8FAFC 0%, #F1F5F9 60%, #F5F5F5 100%)
            `,
          }}
          aria-hidden
        />

        <div className={`relative mx-auto max-w-7xl ${APP_GUTTER} pb-8 pt-6 sm:pb-10 sm:pt-8`}>
          <OgBreadcrumbs
            items={[
              { label: 'OG Trackers', href: '/og-trackers' },
              {
                label: exam?.title || 'Exam',
                href: examSlug ? `/og-trackers/exam/${examSlug}` : '/og-trackers',
              },
              { label: subject?.title || 'Subject' },
            ]}
          />
          <Link
            href={examSlug ? `/og-trackers/exam/${examSlug}` : '/og-trackers'}
            className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-600 hover:text-neutral-950"
          >
            <ArrowLeft className="h-4 w-4" />
            {exam?.title || 'Back to exam'}
          </Link>

          {loading ? (
            <div className="flex items-center py-16 text-neutral-600">
              <Loader2
                className="mr-2 h-5 w-5 animate-spin"
                style={{ color: GUEST_BRAND.blue }}
              />
              Loading playlists…
            </div>
          ) : error && !subject ? (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          ) : subject ? (
            <div className="flex items-start gap-4">
              <span
                className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white shadow-lg"
                style={{ backgroundColor: GUEST_BRAND.blue }}
              >
                <HubIcon name={subject.icon} className="h-7 w-7" />
              </span>
              <div className="min-w-0">
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.16em]"
                  style={{ color: GUEST_BRAND.blue }}
                >
                  {exam?.title || 'Subject'} · choose a creator
                </p>
                <h1 className="mt-1 text-3xl font-bold tracking-tight text-neutral-950 sm:text-4xl">
                  {subject.title}
                </h1>
                {subject.description ? (
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 sm:text-base">
                    {subject.description}
                  </p>
                ) : null}
                <p className="mt-3 text-sm text-neutral-500">
                  Pick one YouTube playlist for this subject. You can switch later —
                  progress on every playlist is kept.
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {!loading && subject ? (
        <section className={`mx-auto max-w-7xl ${APP_GUTTER} pb-16 sm:pb-20`}>
          {error ? (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          ) : null}

          {!playlists.length ? (
            <div className="rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-14 text-center text-sm text-neutral-600">
              No creator playlists yet for this subject. Check back soon.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {playlists.map((playlist) => {
                const active = playlist.pathId === activePathId || playlist.isActive;
                const percent = Math.max(0, Math.min(100, Number(playlist.percent) || 0));
                const busy = enrollingId === playlist.pathId;
                return (
                  <div
                    key={playlist.pathId}
                    className="flex h-full flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-[0_18px_40px_-28px_rgba(15,23,42,0.28)]"
                  >
                    <div className="relative aspect-[16/9] w-full bg-neutral-100">
                      {playlist.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={playlist.thumbnailUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div
                          className="flex h-full w-full items-center justify-center"
                          style={{ backgroundColor: GUEST_BRAND.soft }}
                        >
                          <Youtube
                            className="h-10 w-10"
                            style={{ color: GUEST_BRAND.blue }}
                          />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
                      {active ? (
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Active
                        </span>
                      ) : null}
                      <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-1 text-[10px] font-semibold text-white">
                        <Youtube className="h-3 w-3" />
                        Playlist
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col p-5 sm:p-6">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
                        {playlist.creatorName || playlist.channelTitle || 'Creator'}
                      </p>
                      <h2 className="mt-1 text-lg font-bold tracking-tight text-neutral-950">
                        {playlist.title}
                      </h2>
                    </div>

                    <p className="mt-3 text-sm tabular-nums text-neutral-600">
                      {playlist.videoCount || playlist.totalResources || 0} videos
                      {percent > 0 ? ` · ${percent}% done` : ''}
                    </p>

                    {percent > 0 ? (
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-100">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(percent, 3)}%`,
                            backgroundColor: GUEST_BRAND.blue,
                          }}
                        />
                      </div>
                    ) : null}

                    <div className="mt-auto flex flex-col gap-2 pt-5">
                      <button
                        type="button"
                        onClick={() => enroll(playlist)}
                        disabled={busy}
                        className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                        style={{ backgroundColor: GUEST_BRAND.blue }}
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Youtube className="h-4 w-4" />
                        )}
                        {active
                          ? 'Continue tracker'
                          : percent > 0
                            ? 'Switch & continue'
                            : 'Add to my trackers'}
                      </button>
                      {active ? (
                        <Link
                          href={`/og-trackers/${playlist.slug}`}
                          className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-neutral-700 hover:text-neutral-950"
                        >
                          Open path
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      ) : null}
                    </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
