import OgSubjectPlaylistsPage from '@/features/og-trackers/components/OgSubjectPlaylistsPage';
import OgTrackersComingSoonPage from '@/features/og-trackers/components/OgTrackersComingSoonPage';
import MetaDataJobs from '@/components/ui/Seo';
import { SHOW_OG_TRACKERS } from '@/lib/siteNav';

export async function generateMetadata({ params }) {
  const { subjectSlug } = await params;
  const label = String(subjectSlug || 'subject')
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
  return {
    title: SHOW_OG_TRACKERS
      ? `${label} playlists`
      : 'OG Trackers — Coming soon',
    ...(SHOW_OG_TRACKERS ? {} : { robots: { index: false, follow: false } }),
  };
}

export default function Page() {
  if (!SHOW_OG_TRACKERS) {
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
        seoTitle="Choose a playlist"
        seoDescription="Pick a YouTuber playlist for this subject and track your progress on 10Tracker."
      />
      <OgSubjectPlaylistsPage />
    </>
  );
}
