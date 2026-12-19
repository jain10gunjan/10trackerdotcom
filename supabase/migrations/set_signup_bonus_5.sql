-- Shorten the free runway: 5 practice questions, then a plan.
-- Safe to re-run. Admin pricing can change the number later.
DO $$
BEGIN
  IF to_regclass('public.credit_pricing_settings') IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'credit_pricing_settings'
      AND column_name = 'free_credits_enabled'
  ) THEN
    UPDATE public.credit_pricing_settings
    SET signup_bonus_credits = 5,
        free_credits_enabled = true,
        updated_at = NOW()
    WHERE id = 1;
  ELSE
    UPDATE public.credit_pricing_settings
    SET signup_bonus_credits = 5,
        updated_at = NOW()
    WHERE id = 1;
  END IF;
END $$;
