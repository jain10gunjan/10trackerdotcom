-- Paginated practice boards + mock-score snapshot.
-- Safe to re-run on the app database after setup_practice_leaderboard.sql.

DROP FUNCTION IF EXISTS public.practice_leaderboard_board(TEXT, TEXT, INTEGER);

CREATE OR REPLACE FUNCTION public.practice_leaderboard_board(
  p_area TEXT,
  p_sort TEXT,
  p_limit INTEGER DEFAULT 25,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_area TEXT;
  v_sort TEXT := lower(trim(COALESCE(p_sort, 'correct')));
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 50);
  v_offset INTEGER := GREATEST(COALESCE(p_offset, 0), 0);
  v_min INTEGER;
  v_ready BOOLEAN;
  v_total INTEGER := 0;
  v_result JSONB;
BEGIN
  IF lower(trim(COALESCE(p_area, 'overall'))) IN ('', 'overall', '_overall') THEN
    v_area := '_overall';
  ELSE
    v_area := public.practice_lb_norm_area(p_area);
  END IF;

  IF v_area IS NULL OR v_sort NOT IN ('correct', 'accuracy', 'attempted') THEN
    RAISE EXCEPTION 'invalid leaderboard query';
  END IF;

  v_min := CASE WHEN v_sort = 'accuracy' THEN 10 ELSE 1 END;

  SELECT rebuilt_at IS NOT NULL INTO v_ready
  FROM public.practice_leaderboard_meta
  WHERE id = 1;

  SELECT COUNT(*)::INTEGER
  INTO v_total
  FROM public.practice_leaderboard_stats
  WHERE area = v_area
    AND questions_attempted >= v_min;

  WITH eligible AS (
    SELECT *
    FROM public.practice_leaderboard_stats
    WHERE area = v_area
      AND questions_attempted >= v_min
  ),
  ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          CASE WHEN v_sort = 'accuracy' THEN accuracy END DESC NULLS LAST,
          CASE WHEN v_sort = 'attempted' THEN questions_attempted END DESC NULLS LAST,
          CASE WHEN v_sort = 'correct' THEN questions_correct END DESC NULLS LAST,
          CASE WHEN v_sort = 'accuracy' THEN questions_correct ELSE accuracy END DESC NULLS LAST,
          CASE WHEN v_sort = 'attempted' THEN questions_correct ELSE questions_attempted END DESC NULLS LAST,
          student_key ASC
      ) AS rank,
      student_key,
      questions_attempted,
      questions_correct,
      accuracy
    FROM eligible
  ),
  page AS (
    SELECT
      r.rank,
      public.practice_lb_display_name(r.student_key) AS display_name,
      (
        SELECT p.avatar_url
        FROM public.user_profiles p
        WHERE lower(p.user_email) = lower(r.student_key)
        LIMIT 1
      ) AS avatar_url,
      r.questions_attempted,
      r.questions_correct,
      r.accuracy
    FROM ranked r
    WHERE r.rank > v_offset
      AND r.rank <= v_offset + v_limit
    ORDER BY r.rank
  )
  SELECT jsonb_build_object(
    'ready', COALESCE(v_ready, false),
    'area', CASE WHEN v_area = '_overall' THEN 'overall' ELSE v_area END,
    'sort', v_sort,
    'minAttempted', v_min,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'entries', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'rank', page.rank,
          'displayName', page.display_name,
          'avatarUrl', page.avatar_url,
          'attempted', page.questions_attempted,
          'correct', page.questions_correct,
          'accuracy', page.accuracy
        )
        ORDER BY page.rank
      )
      FROM page
    ), '[]'::JSONB),
    'totals', (
      SELECT jsonb_build_object(
        'students', COUNT(*)::INTEGER,
        'attempted', COALESCE(SUM(questions_attempted), 0)::INTEGER,
        'correct', COALESCE(SUM(questions_correct), 0)::INTEGER
      )
      FROM public.practice_leaderboard_stats
      WHERE area = v_area
    ),
    'exams', COALESCE((
      SELECT jsonb_agg(area ORDER BY area)
      FROM (
        SELECT DISTINCT area
        FROM public.practice_leaderboard_stats
        WHERE area <> '_overall'
          AND questions_attempted > 0
      ) e
    ), '[]'::JSONB)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

CREATE TABLE IF NOT EXISTS public.mock_leaderboard_stats (
  student_key TEXT NOT NULL,
  area TEXT NOT NULL,
  tests_completed INTEGER NOT NULL DEFAULT 0,
  avg_score NUMERIC(6, 2) NOT NULL DEFAULT 0,
  best_score NUMERIC(6, 2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_key, area)
);

CREATE TABLE IF NOT EXISTS public.mock_leaderboard_meta (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  rebuilt_at TIMESTAMPTZ,
  student_rows INTEGER NOT NULL DEFAULT 0
);

INSERT INTO public.mock_leaderboard_meta (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_mock_lb_score
  ON public.mock_leaderboard_stats (area, avg_score DESC, tests_completed DESC, best_score DESC);

CREATE INDEX IF NOT EXISTS idx_mock_lb_tests
  ON public.mock_leaderboard_stats (area, tests_completed DESC, avg_score DESC, best_score DESC);

CREATE INDEX IF NOT EXISTS idx_user_test_attempts_email_completed
  ON public.user_test_attempts (lower(user_email), is_completed);

COMMENT ON TABLE public.mock_leaderboard_stats IS
  'Per-student mock totals. avg_score is the average of each student''s best percentage per completed test.';

CREATE OR REPLACE FUNCTION public.mock_lb_attempt_score(p_percentage NUMERIC, p_score NUMERIC)
RETURNS NUMERIC
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ROUND(
    COALESCE(p_percentage, p_score, 0)::NUMERIC,
    2
  );
$$;

CREATE OR REPLACE FUNCTION public.refresh_mock_leaderboard_student(p_student_key TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key TEXT := NULLIF(lower(trim(COALESCE(p_student_key, ''))), '');
BEGIN
  IF v_key IS NULL THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock_shared(hashtext('mock_lb_rebuild'));
  PERFORM pg_advisory_xact_lock(hashtext('mock_lb_student:' || v_key));

  DELETE FROM public.mock_leaderboard_stats
  WHERE student_key = v_key;

  WITH completed AS (
    SELECT
      v_key AS student_key,
      a.test_id,
      COALESCE(
        public.practice_lb_norm_area(a.examcategory),
        public.practice_lb_norm_area(t.category)
      ) AS area,
      public.mock_lb_attempt_score(a.percentage, a.score) AS score
    FROM public.user_test_attempts a
    LEFT JOIN public.mock_tests t ON t.id = a.test_id
    WHERE a.is_completed = true
      AND lower(trim(COALESCE(a.user_email, ''))) = v_key
      AND a.test_id IS NOT NULL
  ),
  bests AS (
    SELECT student_key, area, test_id, MAX(score) AS best_score
    FROM completed
    WHERE area IS NOT NULL
    GROUP BY student_key, area, test_id
  ),
  exam_rows AS (
    SELECT
      student_key,
      area,
      COUNT(*)::INTEGER AS tests_completed,
      ROUND(AVG(best_score), 2) AS avg_score,
      ROUND(MAX(best_score), 2) AS best_score
    FROM bests
    GROUP BY student_key, area
  ),
  overall_bests AS (
    SELECT student_key, test_id, MAX(score) AS best_score
    FROM completed
    GROUP BY student_key, test_id
  ),
  overall_rows AS (
    SELECT
      student_key,
      '_overall'::TEXT AS area,
      COUNT(*)::INTEGER AS tests_completed,
      ROUND(AVG(best_score), 2) AS avg_score,
      ROUND(MAX(best_score), 2) AS best_score
    FROM overall_bests
    GROUP BY student_key
  )
  INSERT INTO public.mock_leaderboard_stats (
    student_key, area, tests_completed, avg_score, best_score, updated_at
  )
  SELECT student_key, area, tests_completed, avg_score, best_score, NOW()
  FROM exam_rows
  UNION ALL
  SELECT student_key, area, tests_completed, avg_score, best_score, NOW()
  FROM overall_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_mock_leaderboard_snapshot()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('mock_lb_rebuild'));

  DELETE FROM public.mock_leaderboard_stats;

  WITH completed AS (
    SELECT
      lower(trim(a.user_email)) AS student_key,
      a.test_id,
      COALESCE(
        public.practice_lb_norm_area(a.examcategory),
        public.practice_lb_norm_area(t.category)
      ) AS area,
      public.mock_lb_attempt_score(a.percentage, a.score) AS score
    FROM public.user_test_attempts a
    LEFT JOIN public.mock_tests t ON t.id = a.test_id
    WHERE a.is_completed = true
      AND NULLIF(trim(COALESCE(a.user_email, '')), '') IS NOT NULL
      AND a.test_id IS NOT NULL
  ),
  bests AS (
    SELECT student_key, area, test_id, MAX(score) AS best_score
    FROM completed
    WHERE area IS NOT NULL
    GROUP BY student_key, area, test_id
  ),
  exam_rows AS (
    SELECT
      student_key,
      area,
      COUNT(*)::INTEGER AS tests_completed,
      ROUND(AVG(best_score), 2) AS avg_score,
      ROUND(MAX(best_score), 2) AS best_score
    FROM bests
    GROUP BY student_key, area
  ),
  overall_bests AS (
    SELECT student_key, test_id, MAX(score) AS best_score
    FROM completed
    GROUP BY student_key, test_id
  ),
  overall_rows AS (
    SELECT
      student_key,
      '_overall'::TEXT AS area,
      COUNT(*)::INTEGER AS tests_completed,
      ROUND(AVG(best_score), 2) AS avg_score,
      ROUND(MAX(best_score), 2) AS best_score
    FROM overall_bests
    GROUP BY student_key
  )
  INSERT INTO public.mock_leaderboard_stats (
    student_key, area, tests_completed, avg_score, best_score, updated_at
  )
  SELECT student_key, area, tests_completed, avg_score, best_score, NOW()
  FROM exam_rows
  UNION ALL
  SELECT student_key, area, tests_completed, avg_score, best_score, NOW()
  FROM overall_rows;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.mock_leaderboard_meta
  SET rebuilt_at = NOW(),
      student_rows = (
        SELECT COUNT(*)::INTEGER
        FROM public.mock_leaderboard_stats
        WHERE area = '_overall'
      )
  WHERE id = 1;

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.mock_lb_on_attempt_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old TEXT;
  v_new TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_old := NULLIF(lower(trim(COALESCE(OLD.user_email, ''))), '');
    PERFORM public.refresh_mock_leaderboard_student(v_old);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_old := NULLIF(lower(trim(COALESCE(OLD.user_email, ''))), '');
    v_new := NULLIF(lower(trim(COALESCE(NEW.user_email, ''))), '');
    PERFORM public.refresh_mock_leaderboard_student(v_old);
    IF v_new IS DISTINCT FROM v_old THEN
      PERFORM public.refresh_mock_leaderboard_student(v_new);
    END IF;
    RETURN NEW;
  END IF;

  v_new := NULLIF(lower(trim(COALESCE(NEW.user_email, ''))), '');
  PERFORM public.refresh_mock_leaderboard_student(v_new);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mock_lb_attempts ON public.user_test_attempts;
CREATE TRIGGER trg_mock_lb_attempts
AFTER INSERT OR UPDATE OR DELETE ON public.user_test_attempts
FOR EACH ROW
EXECUTE FUNCTION public.mock_lb_on_attempt_change();

CREATE OR REPLACE FUNCTION public.mock_leaderboard_board(
  p_area TEXT,
  p_sort TEXT,
  p_limit INTEGER DEFAULT 25,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_area TEXT;
  v_sort TEXT := lower(trim(COALESCE(p_sort, 'score')));
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 50);
  v_offset INTEGER := GREATEST(COALESCE(p_offset, 0), 0);
  v_ready BOOLEAN;
  v_total INTEGER := 0;
  v_result JSONB;
BEGIN
  IF lower(trim(COALESCE(p_area, 'overall'))) IN ('', 'overall', '_overall') THEN
    v_area := '_overall';
  ELSE
    v_area := public.practice_lb_norm_area(p_area);
  END IF;

  IF v_area IS NULL OR v_sort NOT IN ('score', 'tests') THEN
    RAISE EXCEPTION 'invalid leaderboard query';
  END IF;

  SELECT rebuilt_at IS NOT NULL INTO v_ready
  FROM public.mock_leaderboard_meta
  WHERE id = 1;

  SELECT COUNT(*)::INTEGER
  INTO v_total
  FROM public.mock_leaderboard_stats
  WHERE area = v_area
    AND tests_completed > 0;

  WITH ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          CASE WHEN v_sort = 'tests' THEN tests_completed ELSE avg_score END DESC NULLS LAST,
          CASE WHEN v_sort = 'tests' THEN avg_score ELSE tests_completed END DESC NULLS LAST,
          best_score DESC NULLS LAST,
          student_key ASC
      ) AS rank,
      student_key,
      tests_completed,
      avg_score,
      best_score
    FROM public.mock_leaderboard_stats
    WHERE area = v_area
      AND tests_completed > 0
  ),
  page AS (
    SELECT
      r.rank,
      public.practice_lb_display_name(r.student_key) AS display_name,
      (
        SELECT p.avatar_url
        FROM public.user_profiles p
        WHERE lower(p.user_email) = lower(r.student_key)
        LIMIT 1
      ) AS avatar_url,
      r.tests_completed,
      r.avg_score,
      r.best_score
    FROM ranked r
    WHERE r.rank > v_offset
      AND r.rank <= v_offset + v_limit
    ORDER BY r.rank
  )
  SELECT jsonb_build_object(
    'ready', COALESCE(v_ready, false),
    'area', CASE WHEN v_area = '_overall' THEN 'overall' ELSE v_area END,
    'sort', v_sort,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'entries', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'rank', page.rank,
          'displayName', page.display_name,
          'avatarUrl', page.avatar_url,
          'testsCompleted', page.tests_completed,
          'avgScore', page.avg_score,
          'bestScore', page.best_score
        )
        ORDER BY page.rank
      )
      FROM page
    ), '[]'::JSONB),
    'totals', (
      SELECT jsonb_build_object(
        'students', COUNT(*)::INTEGER,
        'testsCompleted', COALESCE(SUM(tests_completed), 0)::INTEGER,
        'avgScore', COALESCE(ROUND(AVG(avg_score), 2), 0)
      )
      FROM public.mock_leaderboard_stats
      WHERE area = v_area
        AND tests_completed > 0
    ),
    'exams', COALESCE((
      SELECT jsonb_agg(area ORDER BY area)
      FROM (
        SELECT DISTINCT area
        FROM public.mock_leaderboard_stats
        WHERE area <> '_overall'
          AND tests_completed > 0
      ) e
    ), '[]'::JSONB)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.mock_leaderboard_rank(
  p_area TEXT,
  p_sort TEXT,
  p_student_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_area TEXT;
  v_sort TEXT := lower(trim(COALESCE(p_sort, 'score')));
  v_key TEXT := NULLIF(lower(trim(COALESCE(p_student_key, ''))), '');
  v_row public.mock_leaderboard_stats%ROWTYPE;
  v_rank INTEGER;
BEGIN
  IF v_key IS NULL THEN
    RETURN NULL;
  END IF;

  IF lower(trim(COALESCE(p_area, 'overall'))) IN ('', 'overall', '_overall') THEN
    v_area := '_overall';
  ELSE
    v_area := public.practice_lb_norm_area(p_area);
  END IF;

  IF v_area IS NULL OR v_sort NOT IN ('score', 'tests') THEN
    RAISE EXCEPTION 'invalid leaderboard query';
  END IF;

  SELECT *
  INTO v_row
  FROM public.mock_leaderboard_stats s
  WHERE s.area = v_area
    AND lower(s.student_key) = v_key
    AND s.tests_completed > 0
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*)::INTEGER + 1
  INTO v_rank
  FROM public.mock_leaderboard_stats s
  WHERE s.area = v_area
    AND s.tests_completed > 0
    AND (
      CASE
        WHEN v_sort = 'tests' THEN
          s.tests_completed > v_row.tests_completed
          OR (s.tests_completed = v_row.tests_completed AND s.avg_score > v_row.avg_score)
          OR (
            s.tests_completed = v_row.tests_completed
            AND s.avg_score = v_row.avg_score
            AND s.best_score > v_row.best_score
          )
          OR (
            s.tests_completed = v_row.tests_completed
            AND s.avg_score = v_row.avg_score
            AND s.best_score = v_row.best_score
            AND s.student_key < v_row.student_key
          )
        ELSE
          s.avg_score > v_row.avg_score
          OR (s.avg_score = v_row.avg_score AND s.tests_completed > v_row.tests_completed)
          OR (
            s.avg_score = v_row.avg_score
            AND s.tests_completed = v_row.tests_completed
            AND s.best_score > v_row.best_score
          )
          OR (
            s.avg_score = v_row.avg_score
            AND s.tests_completed = v_row.tests_completed
            AND s.best_score = v_row.best_score
            AND s.student_key < v_row.student_key
          )
      END
    );

  RETURN jsonb_build_object(
    'rank', v_rank,
    'displayName', public.practice_lb_display_name(v_row.student_key),
    'testsCompleted', v_row.tests_completed,
    'avgScore', v_row.avg_score,
    'bestScore', v_row.best_score
  );
END;
$$;

ALTER TABLE public.mock_leaderboard_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_leaderboard_meta ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.mock_leaderboard_stats FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.mock_leaderboard_meta FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.mock_leaderboard_stats TO service_role;
GRANT ALL ON TABLE public.mock_leaderboard_meta TO service_role;

REVOKE ALL ON FUNCTION public.practice_leaderboard_board(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mock_lb_attempt_score(NUMERIC, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_mock_leaderboard_student(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_mock_leaderboard_snapshot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mock_lb_on_attempt_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mock_leaderboard_board(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mock_leaderboard_rank(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.practice_leaderboard_board(TEXT, TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_mock_leaderboard_snapshot() TO service_role;
GRANT EXECUTE ON FUNCTION public.mock_leaderboard_board(TEXT, TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.mock_leaderboard_rank(TEXT, TEXT, TEXT) TO service_role;

SELECT public.refresh_mock_leaderboard_snapshot();

NOTIFY pgrst, 'reload schema';
