-- Chapter/topic YouTube lectures for exam practice pages.
-- Independent of OG Trackers. Safe to re-run.
-- Progress and choices are keyed by user email (NextAuth).

CREATE TABLE IF NOT EXISTS public.lecture_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL,
  subject_slug TEXT NOT NULL,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('chapter', 'topic')),
  item_slug TEXT NOT NULL,
  item_title TEXT NOT NULL DEFAULT '',
  creator_name TEXT NOT NULL,
  title TEXT NOT NULL,
  youtube_video_id TEXT NOT NULL,
  youtube_url TEXT,
  duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lecture_resources_item
  ON public.lecture_resources (category, subject_slug, item_kind, item_slug, is_active, sort_order);

CREATE INDEX IF NOT EXISTS idx_lecture_resources_video
  ON public.lecture_resources (youtube_video_id);

CREATE TABLE IF NOT EXISTS public.lecture_choices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_email TEXT NOT NULL,
  category TEXT NOT NULL,
  subject_slug TEXT NOT NULL,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('chapter', 'topic')),
  item_slug TEXT NOT NULL,
  resource_id UUID NOT NULL REFERENCES public.lecture_resources(id) ON DELETE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_email, category, subject_slug, item_kind, item_slug)
);

CREATE INDEX IF NOT EXISTS idx_lecture_choices_email
  ON public.lecture_choices (user_email, category, subject_slug);

CREATE TABLE IF NOT EXISTS public.lecture_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_email TEXT NOT NULL,
  resource_id UUID NOT NULL REFERENCES public.lecture_resources(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')),
  percent_watched INTEGER NOT NULL DEFAULT 0
    CHECK (percent_watched >= 0 AND percent_watched <= 100),
  resume_seconds INTEGER NOT NULL DEFAULT 0
    CHECK (resume_seconds >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_email, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_lecture_progress_email
  ON public.lecture_progress (user_email);

ALTER TABLE public.lecture_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lecture_resources_public_read ON public.lecture_resources;
CREATE POLICY lecture_resources_public_read ON public.lecture_resources
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS lecture_resources_service_all ON public.lecture_resources;
CREATE POLICY lecture_resources_service_all ON public.lecture_resources
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS lecture_choices_deny_anon ON public.lecture_choices;
CREATE POLICY lecture_choices_deny_anon ON public.lecture_choices
  FOR SELECT TO anon USING (false);

DROP POLICY IF EXISTS lecture_choices_service_all ON public.lecture_choices;
CREATE POLICY lecture_choices_service_all ON public.lecture_choices
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS lecture_progress_deny_anon ON public.lecture_progress;
CREATE POLICY lecture_progress_deny_anon ON public.lecture_progress
  FOR SELECT TO anon USING (false);

DROP POLICY IF EXISTS lecture_progress_service_all ON public.lecture_progress;
CREATE POLICY lecture_progress_service_all ON public.lecture_progress
  FOR ALL TO service_role USING (true) WITH CHECK (true);

GRANT SELECT ON public.lecture_resources TO anon, authenticated;
GRANT ALL ON public.lecture_resources TO service_role;
GRANT ALL ON public.lecture_choices TO service_role;
GRANT ALL ON public.lecture_progress TO service_role;

COMMENT ON TABLE public.lecture_resources IS
  'Admin-managed YouTube lecture options for exam chapter/topic practice rows.';
COMMENT ON TABLE public.lecture_choices IS
  'The lecture resource a signed-in student tracks for one chapter or topic.';
COMMENT ON TABLE public.lecture_progress IS
  'Watch progress for a lecture resource. Chapter lecture % uses the chosen resource only.';

NOTIFY pgrst, 'reload schema';
