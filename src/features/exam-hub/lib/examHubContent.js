import { sanitizeArticleHtml } from '@/features/articles/lib/sanitizeArticleHtml';
import { normalizeCategorySlug } from '@/features/exam-hub/lib/categoryKey';

export const EXAM_HUB_CONTENT_SETUP_HINT =
  'Run supabase/migrations/setup_exam_hub_content.sql in Supabase SQL Editor';

export const EXAM_HUB_SEO_TITLE_MAX = 120;
export const EXAM_HUB_SEO_DESCRIPTION_MAX = 320;
export const EXAM_HUB_DESCRIPTION_MAX = 500;
export const EXAM_HUB_CONTENT_HTML_MAX = 200_000;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isMissingExamHubContentTable(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (/exam_hub_content/i.test(message) &&
      /does not exist|could not find|schema cache/i.test(message))
  );
}

export function normalizeExamHubSlug(slug) {
  const value = normalizeCategorySlug(slug);
  return SLUG_RE.test(value) ? value : '';
}

function clip(value, max) {
  return String(value || '').trim().slice(0, max);
}

/** Convert leftover H1s so the hub page keeps a single exam-name H1. */
function demoteHubHeadings(html) {
  return String(html || '')
    .replace(/<h1(\s|>)/gi, '<h2$1')
    .replace(/<\/h1>/gi, '</h2>');
}

export function sanitizeExamHubHtml(html) {
  return demoteHubHeadings(sanitizeArticleHtml(html));
}

export function examHubHtmlHasContent(html) {
  const text = String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 0;
}

export function emptyExamHubContent(slug = '') {
  return {
    slug: slug || '',
    seoTitle: '',
    seoDescription: '',
    contentHtml: '',
    updatedAt: null,
    hasArticle: false,
  };
}

export function mapExamHubContentRow(row, slug = '') {
  if (!row) return emptyExamHubContent(slug);
  const contentHtml = sanitizeExamHubHtml(row.content_html || '');
  return {
    slug: normalizeExamHubSlug(row.slug) || slug || '',
    seoTitle: clip(row.seo_title, EXAM_HUB_SEO_TITLE_MAX),
    seoDescription: clip(row.seo_description, EXAM_HUB_SEO_DESCRIPTION_MAX),
    contentHtml,
    updatedAt: row.updated_at || null,
    hasArticle: examHubHtmlHasContent(contentHtml),
  };
}

export function parseExamHubContentInput(body = {}) {
  const slug = normalizeExamHubSlug(body.slug);
  if (!slug) {
    return { error: 'slug must be lowercase words separated by hyphens' };
  }

  const seoTitle = clip(body.seo_title ?? body.seoTitle, EXAM_HUB_SEO_TITLE_MAX);
  const seoDescription = clip(
    body.seo_description ?? body.seoDescription,
    EXAM_HUB_SEO_DESCRIPTION_MAX
  );
  const description =
    body.description == null ? null : clip(body.description, EXAM_HUB_DESCRIPTION_MAX);

  const rawHtml = String(body.content_html ?? body.contentHtml ?? '');
  if (rawHtml.length > EXAM_HUB_CONTENT_HTML_MAX) {
    return { error: `Hub article is too long (max ${EXAM_HUB_CONTENT_HTML_MAX} characters)` };
  }

  const contentHtml = sanitizeExamHubHtml(rawHtml);
  if (contentHtml.length > EXAM_HUB_CONTENT_HTML_MAX) {
    return { error: `Hub article is too long (max ${EXAM_HUB_CONTENT_HTML_MAX} characters)` };
  }

  return {
    slug,
    seoTitle: seoTitle || null,
    seoDescription: seoDescription || null,
    description,
    contentHtml: examHubHtmlHasContent(contentHtml) ? contentHtml : null,
  };
}

export function hubMetadataTitle(examName, seoTitle) {
  const custom = clip(seoTitle, EXAM_HUB_SEO_TITLE_MAX);
  if (custom) return custom.replace(/\s*\|\s*10tracker\s*$/i, '').trim() || custom;
  const name = String(examName || '').trim() || 'Exam';
  return `${name} Practice Hub`;
}

export function hubMetadataDescription({ examName, examDescription, seoDescription }) {
  const custom = clip(seoDescription, EXAM_HUB_SEO_DESCRIPTION_MAX);
  if (custom) return custom;
  const fallback = String(examDescription || '').trim();
  if (fallback) return fallback;
  const name = String(examName || '').trim() || 'this exam';
  return `Practice topic-wise MCQs and mock tests for ${name} on 10Tracker.`;
}
