import { getSupabaseServer, isValidServiceRoleKey } from '@/lib/supabaseServer';
import {
  emptyExamHubContent,
  isMissingExamHubContentTable,
  mapExamHubContentRow,
  normalizeExamHubSlug,
} from '@/features/exam-hub/lib/examHubContent';

const HUB_CONTENT_COLUMNS = 'slug, seo_title, seo_description, content_html, updated_at';

export async function fetchExamHubContent(categorySlug, { admin = false } = {}) {
  const slug = normalizeExamHubSlug(categorySlug);
  if (!slug) return { ...emptyExamHubContent(), missingTable: false };

  try {
    const supabase = getSupabaseServer(admin && isValidServiceRoleKey());
    const { data, error } = await supabase
      .from('exam_hub_content')
      .select(HUB_CONTENT_COLUMNS)
      .eq('slug', slug)
      .maybeSingle();

    if (error) {
      if (isMissingExamHubContentTable(error)) {
        return { ...emptyExamHubContent(slug), missingTable: true };
      }
      console.error('fetchExamHubContent', error);
      return { ...emptyExamHubContent(slug), missingTable: false };
    }

    return { ...mapExamHubContentRow(data, slug), missingTable: false };
  } catch (err) {
    console.error('fetchExamHubContent', err);
    return { ...emptyExamHubContent(slug), missingTable: false };
  }
}
