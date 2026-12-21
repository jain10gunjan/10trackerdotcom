-- Linked question sets (passage / cloze / RC): sub-questions stay separate rows
-- and share a set_id. The shared passage lives in "directionHTML"
-- (Hindi passage in lang_hi_direction_html).

ALTER TABLE public.examtracker
  ADD COLUMN IF NOT EXISTS set_id text;

ALTER TABLE public.examtracker
  ADD COLUMN IF NOT EXISTS set_order integer;

ALTER TABLE public.examtracker
  ADD COLUMN IF NOT EXISTS lang_hi_direction_html text;

CREATE INDEX IF NOT EXISTS idx_examtracker_category_set
  ON public.examtracker (category, set_id, set_order)
  WHERE set_id IS NOT NULL;

-- Expose the new columns to PostgREST immediately.
NOTIFY pgrst, 'reload schema';
