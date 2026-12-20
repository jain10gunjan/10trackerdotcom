import LectureWatchPage from '@/features/lectures/components/LectureWatchPage';
import MetaDataJobs from '@/components/ui/Seo';

export default function ChapterLecturePage() {
  return (
    <>
      <MetaDataJobs seoTitle="Lecture" seoDescription="Watch a chapter lecture and track progress." />
      <LectureWatchPage itemKind="chapter" />
    </>
  );
}
