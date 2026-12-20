-- Per-exam hub article and SEO fields for /gate-cse, /jee-main, and other category hubs.
-- Run in Supabase SQL Editor after setup_platform_exams.sql.
-- Safe to re-run.

CREATE TABLE IF NOT EXISTS public.exam_hub_content (
  slug TEXT PRIMARY KEY,
  seo_title TEXT,
  seo_description TEXT,
  content_html TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.exam_hub_content IS
  'Admin-managed long-form copy shown on public exam hub pages';
COMMENT ON COLUMN public.exam_hub_content.seo_title IS
  'Optional document title for the hub URL. Falls back to "{exam name} Practice Hub".';
COMMENT ON COLUMN public.exam_hub_content.seo_description IS
  'Optional meta description. Falls back to platform_exams.description.';
COMMENT ON COLUMN public.exam_hub_content.content_html IS
  'Sanitized HTML article rendered below the practice catalog on the hub page.';

ALTER TABLE public.exam_hub_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS exam_hub_content_read ON public.exam_hub_content;
CREATE POLICY exam_hub_content_read ON public.exam_hub_content
  FOR SELECT USING (true);

REVOKE ALL ON public.exam_hub_content FROM anon, authenticated;
GRANT SELECT ON public.exam_hub_content TO anon, authenticated;
GRANT ALL ON public.exam_hub_content TO service_role;

NOTIFY pgrst, 'reload schema';
