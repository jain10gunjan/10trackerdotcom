-- Drop the empty DSA and Placement exam shells so they can be created fresh.
-- Chapters cascade. Paths only lose chapter_id (ON DELETE SET NULL).

DELETE FROM public.og_exams
WHERE slug IN ('dsa', 'placement');
