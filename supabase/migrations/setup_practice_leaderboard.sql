-- Practice leaderboard snapshot.
-- Rankings read a compact per-student table. user_progress stays the source of truth.
-- Safe to re-run. Apply on the app database (db.10tracker.com), not the unused cloud project.

CREATE TABLE IF NOT EXISTS public.practice_leaderboard_stats (
  student_key TEXT NOT NULL,
  area TEXT NOT NULL,
  questions_attempted INTEGER NOT NULL DEFAULT 0,
  questions_correct INTEGER NOT NULL DEFAULT 0,
  accuracy NUMERIC(6, 2) NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_key, area)
);

CREATE TABLE IF NOT EXISTS public.practice_leaderboard_meta (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  rebuilt_at TIMESTAMPTZ,
  student_rows INTEGER NOT NULL DEFAULT 0
);

INSERT INTO public.practice_leaderboard_meta (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_practice_lb_correct
  ON public.practice_leaderboard_stats (area, questions_correct DESC, accuracy DESC, questions_attempted DESC);

CREATE INDEX IF NOT EXISTS idx_practice_lb_accuracy
  ON public.practice_leaderboard_stats (area, accuracy DESC, questions_correct DESC, questions_attempted DESC);

CREATE INDEX IF NOT EXISTS idx_practice_lb_attempted
  ON public.practice_leaderboard_stats (area, questions_attempted DESC, questions_correct DESC, accuracy DESC);

CREATE INDEX IF NOT EXISTS idx_user_progress_email_lower
  ON public.user_progress (lower(email));

COMMENT ON TABLE public.practice_leaderboard_stats IS
  'Per-student practice totals. area = _overall or a normalized exam slug. student_key is internal and never returned to browsers.';

CREATE OR REPLACE FUNCTION public.practice_lb_norm_area(p_area TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(lower(replace(trim(COALESCE(p_area, '')), '_', '-')), '');
$$;

CREATE OR REPLACE FUNCTION public.practice_lb_accuracy(p_correct INTEGER, p_attempted INTEGER)
RETURNS NUMERIC
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN COALESCE(p_attempted, 0) > 0
      THEN ROUND((COALESCE(p_correct, 0)::NUMERIC / p_attempted::NUMERIC) * 100, 2)
    ELSE 0
  END;
$$;

-- Resolve one progress identity to a stable student key.
-- Prefer the row email, then any email stored on the same user_id, then the user_id itself.
CREATE OR REPLACE FUNCTION public.practice_lb_key_for_identity(p_user_id TEXT, p_email TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(lower(trim(COALESCE(p_email, ''))), ''),
    (
      SELECT MAX(NULLIF(lower(trim(email)), ''))
      FROM public.user_progress
      WHERE user_id = p_user_id
    ),
    CASE
      WHEN position('@' IN COALESCE(p_user_id, '')) > 0
        THEN NULLIF(lower(trim(p_user_id)), '')
      ELSE NULLIF(trim(p_user_id), '')
    END
  );
$$;

CREATE OR REPLACE FUNCTION public.practice_lb_user_ids_for_key(p_student_key TEXT)
RETURNS TABLE (user_id TEXT)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH seeds AS (
    SELECT DISTINCT p.user_id
    FROM public.user_progress p
    WHERE p.user_id IS NOT NULL
      AND (
        lower(trim(COALESCE(p.email, ''))) = p_student_key
        OR lower(trim(p.user_id)) = p_student_key
        OR trim(p.user_id) = p_student_key
      )
  ),
  seed_emails AS (
    SELECT DISTINCT lower(trim(p.email)) AS email
    FROM public.user_progress p
    WHERE p.user_id IN (SELECT s.user_id FROM seeds s)
      AND NULLIF(trim(COALESCE(p.email, '')), '') IS NOT NULL
  )
  SELECT DISTINCT p.user_id
  FROM public.user_progress p
  WHERE p.user_id IN (SELECT s.user_id FROM seeds s)
     OR lower(trim(COALESCE(p.email, ''))) IN (SELECT e.email FROM seed_emails e)
     OR lower(trim(p.user_id)) IN (SELECT e.email FROM seed_emails e);
$$;

CREATE OR REPLACE FUNCTION public.refresh_practice_leaderboard_student(p_student_key TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key TEXT := NULLIF(trim(COALESCE(p_student_key, '')), '');
  v_canonical TEXT;
BEGIN
  IF v_key IS NULL THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock_shared(hashtext('practice_lb_rebuild'));

  SELECT COALESCE(
    MAX(NULLIF(lower(trim(p.email)), '')),
    MAX(
      CASE
        WHEN position('@' IN COALESCE(p.user_id, '')) > 0 THEN lower(trim(p.user_id))
      END
    ),
    v_key
  )
  INTO v_canonical
  FROM public.user_progress p
  WHERE p.user_id IN (SELECT u.user_id FROM public.practice_lb_user_ids_for_key(v_key) u);

  IF v_canonical IS NULL THEN
    v_canonical := v_key;
  END IF;

  -- Lock aliases in a stable order so two refreshes cannot deadlock.
  IF v_canonical IS DISTINCT FROM v_key AND v_canonical < v_key THEN
    PERFORM pg_advisory_xact_lock(hashtext('practice_lb_student:' || v_canonical));
    PERFORM pg_advisory_xact_lock(hashtext('practice_lb_student:' || v_key));
  ELSIF v_canonical IS DISTINCT FROM v_key THEN
    PERFORM pg_advisory_xact_lock(hashtext('practice_lb_student:' || v_key));
    PERFORM pg_advisory_xact_lock(hashtext('practice_lb_student:' || v_canonical));
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('practice_lb_student:' || v_key));
  END IF;

  DELETE FROM public.practice_leaderboard_stats
  WHERE student_key = v_key
     OR student_key = v_canonical;

  WITH keyed AS (
    SELECT
      public.practice_lb_norm_area(p.area) AS area,
      NULLIF(trim(p.topic), '') AS topic,
      p.completedquestions,
      p.correctanswers,
      COALESCE(p.points, 0) AS points
    FROM public.user_progress p
    WHERE p.user_id IN (SELECT u.user_id FROM public.practice_lb_user_ids_for_key(v_canonical) u)
  ),
  attempted AS (
    SELECT DISTINCT k.area, NULLIF(trim(qid), '') AS qid
    FROM keyed k
    CROSS JOIN LATERAL unnest(COALESCE(k.completedquestions, ARRAY[]::TEXT[])) AS qid
    WHERE k.area IS NOT NULL
  ),
  correct_raw AS (
    SELECT DISTINCT k.area, NULLIF(trim(qid), '') AS qid
    FROM keyed k
    CROSS JOIN LATERAL unnest(COALESCE(k.correctanswers, ARRAY[]::TEXT[])) AS qid
    WHERE k.area IS NOT NULL
  ),
  correct AS (
    SELECT c.area, c.qid
    FROM correct_raw c
    INNER JOIN attempted a ON a.area = c.area AND a.qid = c.qid
    WHERE c.qid IS NOT NULL
  ),
  topic_points AS (
    SELECT area, topic, MAX(points) AS points
    FROM keyed
    WHERE area IS NOT NULL
    GROUP BY area, topic
  ),
  exam_attempted AS (
    SELECT area, COUNT(*)::INTEGER AS questions_attempted
    FROM attempted
    WHERE qid IS NOT NULL
    GROUP BY area
  ),
  exam_correct AS (
    SELECT area, COUNT(*)::INTEGER AS questions_correct
    FROM correct
    GROUP BY area
  ),
  exam_points AS (
    SELECT area, COALESCE(SUM(points), 0)::INTEGER AS points
    FROM topic_points
    GROUP BY area
  ),
  exam_rows AS (
    SELECT
      v_canonical AS student_key,
      ea.area,
      ea.questions_attempted,
      COALESCE(ec.questions_correct, 0) AS questions_correct,
      public.practice_lb_accuracy(COALESCE(ec.questions_correct, 0), ea.questions_attempted) AS accuracy,
      COALESCE(ep.points, 0) AS points
    FROM exam_attempted ea
    LEFT JOIN exam_correct ec ON ec.area = ea.area
    LEFT JOIN exam_points ep ON ep.area = ea.area
    WHERE ea.questions_attempted > 0
  ),
  overall_attempted AS (
    SELECT COUNT(DISTINCT qid)::INTEGER AS questions_attempted
    FROM attempted
    WHERE qid IS NOT NULL
  ),
  overall_correct AS (
    SELECT COUNT(DISTINCT c.qid)::INTEGER AS questions_correct
    FROM correct c
  ),
  overall_points AS (
    SELECT COALESCE(SUM(points), 0)::INTEGER AS points
    FROM topic_points
  )
  INSERT INTO public.practice_leaderboard_stats (
    student_key, area, questions_attempted, questions_correct, accuracy, points, updated_at
  )
  SELECT student_key, area, questions_attempted, questions_correct, accuracy, points, NOW()
  FROM exam_rows
  UNION ALL
  SELECT
    v_canonical,
    '_overall',
    oa.questions_attempted,
    oc.questions_correct,
    public.practice_lb_accuracy(oc.questions_correct, oa.questions_attempted),
    op.points,
    NOW()
  FROM overall_attempted oa
  CROSS JOIN overall_correct oc
  CROSS JOIN overall_points op
  WHERE oa.questions_attempted > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_practice_leaderboard_snapshot()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('practice_lb_rebuild'));

  DELETE FROM public.practice_leaderboard_stats;

  WITH id_email AS (
    SELECT
      user_id,
      MAX(NULLIF(lower(trim(email)), '')) AS email
    FROM public.user_progress
    WHERE user_id IS NOT NULL AND trim(user_id) <> ''
    GROUP BY user_id
  ),
  keyed AS (
    SELECT
      COALESCE(
        NULLIF(lower(trim(COALESCE(p.email, ''))), ''),
        ie.email,
        CASE
          WHEN position('@' IN COALESCE(p.user_id, '')) > 0
            THEN NULLIF(lower(trim(p.user_id)), '')
          ELSE NULLIF(trim(p.user_id), '')
        END
      ) AS student_key,
      public.practice_lb_norm_area(p.area) AS area,
      NULLIF(trim(p.topic), '') AS topic,
      p.completedquestions,
      p.correctanswers,
      COALESCE(p.points, 0) AS points
    FROM public.user_progress p
    LEFT JOIN id_email ie ON ie.user_id = p.user_id
  ),
  attempted AS (
    SELECT DISTINCT k.student_key, k.area, NULLIF(trim(qid), '') AS qid
    FROM keyed k
    CROSS JOIN LATERAL unnest(COALESCE(k.completedquestions, ARRAY[]::TEXT[])) AS qid
    WHERE k.student_key IS NOT NULL AND k.area IS NOT NULL
  ),
  correct_raw AS (
    SELECT DISTINCT k.student_key, k.area, NULLIF(trim(qid), '') AS qid
    FROM keyed k
    CROSS JOIN LATERAL unnest(COALESCE(k.correctanswers, ARRAY[]::TEXT[])) AS qid
    WHERE k.student_key IS NOT NULL AND k.area IS NOT NULL
  ),
  correct AS (
    SELECT c.student_key, c.area, c.qid
    FROM correct_raw c
    INNER JOIN attempted a
      ON a.student_key = c.student_key AND a.area = c.area AND a.qid = c.qid
    WHERE c.qid IS NOT NULL
  ),
  topic_points AS (
    SELECT student_key, area, topic, MAX(points) AS points
    FROM keyed
    WHERE student_key IS NOT NULL AND area IS NOT NULL
    GROUP BY student_key, area, topic
  ),
  exam_attempted AS (
    SELECT student_key, area, COUNT(*)::INTEGER AS questions_attempted
    FROM attempted
    WHERE qid IS NOT NULL
    GROUP BY student_key, area
  ),
  exam_correct AS (
    SELECT student_key, area, COUNT(*)::INTEGER AS questions_correct
    FROM correct
    GROUP BY student_key, area
  ),
  exam_points AS (
    SELECT student_key, area, COALESCE(SUM(points), 0)::INTEGER AS points
    FROM topic_points
    GROUP BY student_key, area
  ),
  exam_rows AS (
    SELECT
      ea.student_key,
      ea.area,
      ea.questions_attempted,
      COALESCE(ec.questions_correct, 0) AS questions_correct,
      public.practice_lb_accuracy(COALESCE(ec.questions_correct, 0), ea.questions_attempted) AS accuracy,
      COALESCE(ep.points, 0) AS points
    FROM exam_attempted ea
    LEFT JOIN exam_correct ec
      ON ec.student_key = ea.student_key AND ec.area = ea.area
    LEFT JOIN exam_points ep
      ON ep.student_key = ea.student_key AND ep.area = ea.area
    WHERE ea.questions_attempted > 0
  ),
  overall_attempted AS (
    SELECT student_key, COUNT(DISTINCT qid)::INTEGER AS questions_attempted
    FROM attempted
    WHERE qid IS NOT NULL
    GROUP BY student_key
  ),
  overall_correct AS (
    SELECT student_key, COUNT(DISTINCT qid)::INTEGER AS questions_correct
    FROM correct
    GROUP BY student_key
  ),
  overall_points AS (
    SELECT student_key, COALESCE(SUM(points), 0)::INTEGER AS points
    FROM topic_points
    GROUP BY student_key
  ),
  overall_rows AS (
    SELECT
      oa.student_key,
      '_overall'::TEXT AS area,
      oa.questions_attempted,
      COALESCE(oc.questions_correct, 0) AS questions_correct,
      public.practice_lb_accuracy(COALESCE(oc.questions_correct, 0), oa.questions_attempted) AS accuracy,
      COALESCE(op.points, 0) AS points
    FROM overall_attempted oa
    LEFT JOIN overall_correct oc ON oc.student_key = oa.student_key
    LEFT JOIN overall_points op ON op.student_key = oa.student_key
    WHERE oa.questions_attempted > 0
  )
  INSERT INTO public.practice_leaderboard_stats (
    student_key, area, questions_attempted, questions_correct, accuracy, points, updated_at
  )
  SELECT student_key, area, questions_attempted, questions_correct, accuracy, points, NOW()
  FROM exam_rows
  UNION ALL
  SELECT student_key, area, questions_attempted, questions_correct, accuracy, points, NOW()
  FROM overall_rows;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.practice_leaderboard_meta
  SET rebuilt_at = NOW(),
      student_rows = (
        SELECT COUNT(*)::INTEGER
        FROM public.practice_leaderboard_stats
        WHERE area = '_overall'
      )
  WHERE id = 1;

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.practice_lb_on_progress_change()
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
    v_old := public.practice_lb_key_for_identity(OLD.user_id, OLD.email);
    PERFORM public.refresh_practice_leaderboard_student(v_old);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_old := public.practice_lb_key_for_identity(OLD.user_id, OLD.email);
    v_new := public.practice_lb_key_for_identity(NEW.user_id, NEW.email);
    PERFORM public.refresh_practice_leaderboard_student(v_old);
    IF v_new IS DISTINCT FROM v_old THEN
      PERFORM public.refresh_practice_leaderboard_student(v_new);
    END IF;
    RETURN NEW;
  END IF;

  v_new := public.practice_lb_key_for_identity(NEW.user_id, NEW.email);
  PERFORM public.refresh_practice_leaderboard_student(v_new);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_practice_lb_progress ON public.user_progress;
CREATE TRIGGER trg_practice_lb_progress
AFTER INSERT OR UPDATE OR DELETE ON public.user_progress
FOR EACH ROW
EXECUTE FUNCTION public.practice_lb_on_progress_change();

CREATE OR REPLACE FUNCTION public.practice_lb_display_name(p_student_key TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(trim(p.display_name), ''),
    NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
    'Student'
  )
  FROM (SELECT p_student_key AS student_key) s
  LEFT JOIN public.user_profiles p ON lower(p.user_email) = lower(s.student_key);
$$;

CREATE OR REPLACE FUNCTION public.practice_leaderboard_board(
  p_area TEXT,
  p_sort TEXT,
  p_limit INTEGER DEFAULT 50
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
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_min INTEGER;
  v_ready BOOLEAN;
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
    ORDER BY r.rank
    LIMIT v_limit
  )
  SELECT jsonb_build_object(
    'ready', COALESCE(v_ready, false),
    'area', CASE WHEN v_area = '_overall' THEN 'overall' ELSE v_area END,
    'sort', v_sort,
    'minAttempted', v_min,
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

CREATE OR REPLACE FUNCTION public.practice_leaderboard_rank(
  p_area TEXT,
  p_sort TEXT,
  p_student_key TEXT,
  p_student_key_alt TEXT DEFAULT NULL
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
  v_min INTEGER;
  v_key TEXT := NULLIF(lower(trim(COALESCE(p_student_key, ''))), '');
  v_alt TEXT := NULLIF(trim(COALESCE(p_student_key_alt, '')), '');
  v_row public.practice_leaderboard_stats%ROWTYPE;
  v_rank INTEGER;
BEGIN
  IF v_key IS NULL AND v_alt IS NULL THEN
    RETURN NULL;
  END IF;

  IF lower(trim(COALESCE(p_area, 'overall'))) IN ('', 'overall', '_overall') THEN
    v_area := '_overall';
  ELSE
    v_area := public.practice_lb_norm_area(p_area);
  END IF;

  IF v_area IS NULL OR v_sort NOT IN ('correct', 'accuracy', 'attempted') THEN
    RAISE EXCEPTION 'invalid leaderboard query';
  END IF;

  v_min := CASE WHEN v_sort = 'accuracy' THEN 10 ELSE 1 END;

  SELECT *
  INTO v_row
  FROM public.practice_leaderboard_stats s
  WHERE s.area = v_area
    AND (
      (v_key IS NOT NULL AND lower(s.student_key) = v_key)
      OR (v_alt IS NOT NULL AND s.student_key = v_alt)
    )
  ORDER BY CASE WHEN v_key IS NOT NULL AND lower(s.student_key) = v_key THEN 0 ELSE 1 END
  LIMIT 1;

  IF NOT FOUND OR v_row.questions_attempted < v_min THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*)::INTEGER + 1
  INTO v_rank
  FROM public.practice_leaderboard_stats s
  WHERE s.area = v_area
    AND s.questions_attempted >= v_min
    AND (
      CASE
        WHEN v_sort = 'accuracy' THEN
          s.accuracy > v_row.accuracy
          OR (s.accuracy = v_row.accuracy AND s.questions_correct > v_row.questions_correct)
          OR (s.accuracy = v_row.accuracy AND s.questions_correct = v_row.questions_correct AND s.questions_attempted > v_row.questions_attempted)
          OR (
            s.accuracy = v_row.accuracy
            AND s.questions_correct = v_row.questions_correct
            AND s.questions_attempted = v_row.questions_attempted
            AND s.student_key < v_row.student_key
          )
        WHEN v_sort = 'attempted' THEN
          s.questions_attempted > v_row.questions_attempted
          OR (s.questions_attempted = v_row.questions_attempted AND s.accuracy > v_row.accuracy)
          OR (
            s.questions_attempted = v_row.questions_attempted
            AND s.accuracy = v_row.accuracy
            AND s.questions_correct > v_row.questions_correct
          )
          OR (
            s.questions_attempted = v_row.questions_attempted
            AND s.accuracy = v_row.accuracy
            AND s.questions_correct = v_row.questions_correct
            AND s.student_key < v_row.student_key
          )
        ELSE
          s.questions_correct > v_row.questions_correct
          OR (s.questions_correct = v_row.questions_correct AND s.accuracy > v_row.accuracy)
          OR (
            s.questions_correct = v_row.questions_correct
            AND s.accuracy = v_row.accuracy
            AND s.questions_attempted > v_row.questions_attempted
          )
          OR (
            s.questions_correct = v_row.questions_correct
            AND s.accuracy = v_row.accuracy
            AND s.questions_attempted = v_row.questions_attempted
            AND s.student_key < v_row.student_key
          )
      END
    );

  RETURN jsonb_build_object(
    'rank', v_rank,
    'displayName', public.practice_lb_display_name(v_row.student_key),
    'attempted', v_row.questions_attempted,
    'correct', v_row.questions_correct,
    'accuracy', v_row.accuracy
  );
END;
$$;

ALTER TABLE public.practice_leaderboard_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_leaderboard_meta ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.practice_leaderboard_stats FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.practice_leaderboard_meta FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.practice_leaderboard_stats TO service_role;
GRANT ALL ON TABLE public.practice_leaderboard_meta TO service_role;

REVOKE ALL ON FUNCTION public.practice_lb_norm_area(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.practice_lb_accuracy(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.practice_lb_key_for_identity(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.practice_lb_user_ids_for_key(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_practice_leaderboard_student(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_practice_leaderboard_snapshot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.practice_lb_on_progress_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.practice_lb_display_name(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.practice_leaderboard_board(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.practice_leaderboard_rank(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.refresh_practice_leaderboard_snapshot() TO service_role;
GRANT EXECUTE ON FUNCTION public.practice_leaderboard_board(TEXT, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.practice_leaderboard_rank(TEXT, TEXT, TEXT, TEXT) TO service_role;

SELECT public.refresh_practice_leaderboard_snapshot();

NOTIFY pgrst, 'reload schema';
