-- OG Trackers: Exam → Subject → YouTube playlists + per-user enrollments
-- Safe to re-run. Catalog paths stay shared; progress is kept across switches.

-- ── Path study settings (if missing) ───────────────────────────────────────
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS sequential_unlock BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS weekly_goal INTEGER NOT NULL DEFAULT 3;
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS unlock_threshold INTEGER NOT NULL DEFAULT 70;

-- ── Private / AI path fields (kept for future; not used in catalog UX) ──
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS owner_email TEXT;
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'catalog';
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS playlist_id TEXT;

CREATE INDEX IF NOT EXISTS idx_og_paths_owner
  ON public.og_paths (owner_email, created_at DESC)
  WHERE owner_email IS NOT NULL;

-- ── Creator playlist metadata ──────────────────────────────────────────
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS creator_name TEXT;
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS youtube_playlist_id TEXT;
ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS youtube_channel_title TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_og_paths_youtube_playlist_unique
  ON public.og_paths (youtube_playlist_id)
  WHERE youtube_playlist_id IS NOT NULL AND owner_email IS NULL;

-- ── Exams ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.og_exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'GraduationCap',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_og_exams_active_sort
  ON public.og_exams (is_active, sort_order);

-- ── Subjects (DB table remains og_chapters; UI label = Subject) ────────
CREATE TABLE IF NOT EXISTS public.og_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.og_exams(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'BookOpen',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'coming_soon'
    CHECK (status IN ('live', 'coming_soon', 'draft')),
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (exam_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_og_chapters_exam_sort
  ON public.og_chapters (exam_id, is_active, sort_order);

ALTER TABLE public.og_paths
  ADD COLUMN IF NOT EXISTS chapter_id UUID REFERENCES public.og_chapters(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_og_paths_chapter
  ON public.og_paths (chapter_id)
  WHERE chapter_id IS NOT NULL;

-- ── Enrollments (one active playlist per subject; history kept) ────────
CREATE TABLE IF NOT EXISTS public.og_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_email TEXT NOT NULL,
  path_id UUID NOT NULL REFERENCES public.og_paths(id) ON DELETE CASCADE,
  chapter_id UUID NOT NULL REFERENCES public.og_chapters(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deactivated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_email, path_id)
);

CREATE INDEX IF NOT EXISTS idx_og_enrollments_email_active
  ON public.og_enrollments (user_email, is_active);
CREATE INDEX IF NOT EXISTS idx_og_enrollments_chapter
  ON public.og_enrollments (user_email, chapter_id, is_active);

-- At most one active enrollment per user+subject
CREATE UNIQUE INDEX IF NOT EXISTS idx_og_enrollments_one_active_per_subject
  ON public.og_enrollments (user_email, chapter_id)
  WHERE is_active = true;

ALTER TABLE public.og_enrollments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS og_enrollments_deny_anon ON public.og_enrollments;
CREATE POLICY og_enrollments_deny_anon ON public.og_enrollments
  FOR SELECT TO anon USING (false);
DROP POLICY IF EXISTS og_enrollments_service_all ON public.og_enrollments;
CREATE POLICY og_enrollments_service_all ON public.og_enrollments
  FOR ALL TO service_role USING (true) WITH CHECK (true);
GRANT ALL ON public.og_enrollments TO service_role;

-- ── Progress: skip + device + resume seconds ───────────────────────────
ALTER TABLE public.og_progress
  DROP CONSTRAINT IF EXISTS og_progress_status_check;
ALTER TABLE public.og_progress
  ADD CONSTRAINT og_progress_status_check
  CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'SKIPPED', 'COMPLETED'));

ALTER TABLE public.og_progress
  ADD COLUMN IF NOT EXISTS last_device_label TEXT;
ALTER TABLE public.og_progress
  ADD COLUMN IF NOT EXISTS last_token_id UUID;
ALTER TABLE public.og_progress
  ADD COLUMN IF NOT EXISTS resume_seconds INTEGER NOT NULL DEFAULT 0
    CHECK (resume_seconds >= 0);

-- ── Catalog RLS: public paths only (owner_email null) ──────────────────
DROP POLICY IF EXISTS og_paths_public_read ON public.og_paths;
CREATE POLICY og_paths_public_read ON public.og_paths
  FOR SELECT TO anon, authenticated
  USING (is_active = true AND owner_email IS NULL);

DROP POLICY IF EXISTS og_resources_public_read ON public.og_resources;
CREATE POLICY og_resources_public_read ON public.og_resources
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.og_paths p
      WHERE p.id = path_id
        AND p.is_active = true
        AND p.owner_email IS NULL
    )
  );

ALTER TABLE public.og_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.og_chapters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS og_exams_public_read ON public.og_exams;
CREATE POLICY og_exams_public_read ON public.og_exams
  FOR SELECT TO anon, authenticated
  USING (is_active = true);
DROP POLICY IF EXISTS og_exams_service_all ON public.og_exams;
CREATE POLICY og_exams_service_all ON public.og_exams
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS og_chapters_public_read ON public.og_chapters;
CREATE POLICY og_chapters_public_read ON public.og_chapters
  FOR SELECT TO anon, authenticated
  USING (is_active = true);
DROP POLICY IF EXISTS og_chapters_service_all ON public.og_chapters;
CREATE POLICY og_chapters_service_all ON public.og_chapters
  FOR ALL TO service_role USING (true) WITH CHECK (true);

GRANT SELECT ON public.og_exams TO anon, authenticated;
GRANT SELECT ON public.og_chapters TO anon, authenticated;
GRANT ALL ON public.og_exams TO service_role;
GRANT ALL ON public.og_chapters TO service_role;

-- ── Seed exams + GATE CSE subjects ─────────────────────────────────────
INSERT INTO public.og_exams (slug, title, description, icon, sort_order, is_featured, is_active)
VALUES (
  'gate-cse',
  'GATE CSE',
  'Subject-wise YouTube playlist trackers — pick a creator and track progress.',
  'Cpu',
  10,
  true,
  true
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_featured = EXCLUDED.is_featured,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

INSERT INTO public.og_exams (slug, title, description, icon, sort_order, is_featured, is_active)
VALUES
  (
    'dsa',
    'DSA',
    'Data Structures & Algorithms playlist trackers.',
    'Code2',
    20,
    false,
    true
  ),
  (
    'placement',
    'Placement',
    'Interview-ready playlist trackers.',
    'Briefcase',
    30,
    false,
    true
  )
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

WITH exam AS (
  SELECT id FROM public.og_exams WHERE slug = 'gate-cse' LIMIT 1
)
INSERT INTO public.og_chapters (exam_id, slug, title, description, icon, sort_order, status, is_active)
SELECT exam.id, v.slug, v.title, v.description, v.icon, v.sort_order, v.status, true
FROM exam
CROSS JOIN (
  VALUES
    ('discrete-mathematics', 'Discrete Mathematics', 'Sets, logic, graphs, combinatorics.', 'Brain', 10, 'coming_soon'),
    ('digital-logic', 'Digital Logic', 'Boolean algebra, circuits, number systems.', 'Cpu', 20, 'coming_soon'),
    ('computer-organization', 'Computer Organization', 'Architecture, memory, pipelining.', 'Server', 30, 'coming_soon'),
    ('programming-ds', 'Programming & Data Structures', 'C/C++ fundamentals and core DS for GATE.', 'Code2', 40, 'coming_soon'),
    ('algorithms', 'Algorithms', 'Complexity, sorting, graphs, DP.', 'Layers', 50, 'coming_soon'),
    ('theory-of-computation', 'Theory of Computation', 'Automata, grammars, decidability.', 'BookOpen', 60, 'coming_soon'),
    ('compiler-design', 'Compiler Design', 'Lexing, parsing, optimization.', 'FileCode', 70, 'coming_soon'),
    ('operating-systems', 'Operating Systems', 'Processes, scheduling, memory, sync.', 'Terminal', 80, 'coming_soon'),
    ('databases', 'Databases', 'ER, SQL, normalization, transactions.', 'Database', 90, 'coming_soon'),
    ('computer-networks', 'Computer Networks', 'OSI/TCP-IP, routing, reliability.', 'Globe', 100, 'coming_soon')
) AS v(slug, title, description, icon, sort_order, status)
ON CONFLICT (exam_id, slug) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();
