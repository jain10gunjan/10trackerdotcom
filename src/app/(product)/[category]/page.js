import { notFound } from 'next/navigation';
import ExamHubPage from '@/features/exam-hub/components/ExamHubPage';
import ExamHubArticle from '@/features/exam-hub/components/ExamHubArticle';
import { fetchHubPageData } from '@/features/exam-hub/lib/fetchHubPageData';
import { normalizeCategorySlug } from '@/features/exam-hub/lib/categoryKey';
import {
  hubMetadataDescription,
  hubMetadataTitle,
} from '@/features/exam-hub/lib/examHubContent';

export const revalidate = 120;

export async function generateMetadata({ params }) {
  const { category } = await params;
  const slug = normalizeCategorySlug(category);
  const data = await fetchHubPageData(slug);

  if (!data) {
    return {
      title: 'Exam not found',
      description: 'This exam is not available on 10Tracker.',
      robots: { index: false, follow: false },
    };
  }

  const name = data.exam?.name || slug;
  const title = hubMetadataTitle(name, data.hubContent?.seoTitle);
  const description = hubMetadataDescription({
    examName: name,
    examDescription: data.exam?.description,
    seoDescription: data.hubContent?.seoDescription,
  });

  return {
    title,
    description,
    alternates: { canonical: `/${slug}` },
    openGraph: {
      title,
      description,
      url: `/${slug}`,
      type: 'website',
    },
  };
}

export default async function CategoryHubPage({ params }) {
  const { category } = await params;
  const slug = normalizeCategorySlug(category);
  const data = await fetchHubPageData(slug);

  if (!data) {
    notFound();
  }

  const articleHtml = data.hubContent?.hasArticle ? data.hubContent.contentHtml : '';

  return (
    <ExamHubPage
      exam={data.exam}
      categorySlug={slug}
      initialSubjects={data.subjects}
      mockTestCount={data.mockTestCount}
      topicMockCount={data.topicMockCount}
      dailyPracticeCount={data.dailyPracticeCount}
      hasHubArticle={Boolean(articleHtml)}
    >
      {articleHtml ? (
        <ExamHubArticle
          examName={data.exam?.name}
          html={articleHtml}
          updatedAt={data.hubContent?.updatedAt}
        />
      ) : null}
    </ExamHubPage>
  );
}
