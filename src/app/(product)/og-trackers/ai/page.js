import OgAiPlaylistPage from '@/features/og-trackers/components/OgAiPlaylistPage';
import OgTrackersComingSoonPage from '@/features/og-trackers/components/OgTrackersComingSoonPage';
import MetaDataJobs from '@/components/ui/Seo';
import { SHOW_OG_AI_PLAYLIST, SHOW_OG_TRACKERS } from '@/lib/siteNav';

export const metadata = {
  title:
    SHOW_OG_TRACKERS && SHOW_OG_AI_PLAYLIST
      ? 'Build a playlist tracker'
      : 'OG Trackers — Coming soon',
  ...(!SHOW_OG_TRACKERS || !SHOW_OG_AI_PLAYLIST
    ? { robots: { index: false, follow: false } }
    : {}),
};

export default function Page() {
  if (!SHOW_OG_TRACKERS || !SHOW_OG_AI_PLAYLIST) {
    return (
      <>
        <MetaDataJobs
          seoTitle="OG Trackers — Coming soon"
          seoDescription="Structured learning paths are coming soon on 10Tracker."
        />
        <OgTrackersComingSoonPage />
      </>
    );
  }

  return (
    <>
      <MetaDataJobs
        seoTitle="Build a playlist tracker"
        seoDescription="Turn a GATE CSE YouTube playlist into a private tracker with practice and mocks."
      />
      <OgAiPlaylistPage />
    </>
  );
}
