import { cache } from 'react';
import { getSupabaseServer } from '@/lib/supabaseServer';
import { fetchActiveMockTests } from '@/features/mock-test/lib/mockTestUtils';
import { isTopicWiseTest } from '@/features/mock-test/lib/topicWiseTest';
import { fetchExamHubMeta } from '@/features/exam-hub/lib/fetchExamHubMeta';
import { fetchExamSubjects } from '@/features/exam-hub/lib/fetchExamSubjects';
import { fetchExamHubContent } from '@/features/exam-hub/lib/fetchExamHubContent';
import { categorySlugToDbKey } from '@/features/exam-hub/lib/categoryKey';

async function fetchDailyPracticeCount(categorySlug) {
  try {
    const supabase = getSupabaseServer(false);
    const dbCategory = categorySlugToDbKey(categorySlug);
    const { count, error } = await supabase
      .from('daily_practice_sets')
      .select('id', { count: 'exact', head: true })
      .eq('category', dbCategory)
      .eq('is_active', true);

    if (error) {
      if (error.code === '42P01') return 0;
      return 0;
    }
    return count || 0;
  } catch {
    return 0;
  }
}

async function fetchHubPageDataUncached(categorySlug) {
  const exam = await fetchExamHubMeta(categorySlug);
  if (!exam) return null;

  const [subjects, mockResult, dailyPracticeCount, hubContent] = await Promise.all([
    fetchExamSubjects(categorySlug),
    fetchActiveMockTests(getSupabaseServer(false), categorySlug).catch(() => ({ data: [] })),
    fetchDailyPracticeCount(categorySlug),
    fetchExamHubContent(categorySlug),
  ]);

  const mocks = mockResult?.data || [];
  const topicMockCount = mocks.filter(isTopicWiseTest).length;

  return {
    exam,
    subjects,
    mockTestCount: mocks.length,
    topicMockCount,
    dailyPracticeCount,
    hubContent,
  };
}

export const fetchHubPageData = cache(fetchHubPageDataUncached);
