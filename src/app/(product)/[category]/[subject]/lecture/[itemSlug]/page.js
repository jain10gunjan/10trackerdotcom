import LectureWatchPage from '@/features/lectures/components/LectureWatchPage';
import MetaDataJobs from '@/components/ui/Seo';

export default function TopicLecturePage() {
  return (
    <>
      <MetaDataJobs seoTitle="Lecture" seoDescription="Watch a topic lecture and track progress." />
      <LectureWatchPage itemKind="topic" />
    </>
  );
}
