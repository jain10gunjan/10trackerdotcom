'use client';

import { useEffect, useState } from 'react';
import { useCredits } from '@/context/CreditsContext';
import {
  FREE_CREDITS_ENABLED,
  SIGNUP_BONUS_CREDITS,
  SUBSCRIPTION_PLANS,
} from '@/features/credits/lib/constants';

/** Live signup bonus and day-pass price. Falls back to code defaults until pricing loads. */
export function useOfferConfig() {
  const { signupBonus, freeCreditsEnabled, plans } = useCredits();
  const [remote, setRemote] = useState(null);
  const walletPlan = plans?.day_pass;

  useEffect(() => {
    if (walletPlan) return undefined;
    let cancelled = false;
    fetch('/api/pricing/offer')
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.success) setRemote(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [walletPlan]);

  const dayPassPriceInr =
    Number(walletPlan?.priceInr) ||
    Number(remote?.dayPassPriceInr) ||
    SUBSCRIPTION_PLANS.day_pass.priceInr;

  if (walletPlan) {
    return {
      ready: true,
      freeCreditsEnabled: freeCreditsEnabled !== false,
      signupBonus,
      dayPassPriceInr,
    };
  }

  if (remote) {
    return {
      ready: true,
      freeCreditsEnabled: remote.freeCreditsEnabled !== false,
      signupBonus: remote.signupBonus,
      dayPassPriceInr,
    };
  }

  return {
    ready: false,
    freeCreditsEnabled: FREE_CREDITS_ENABLED,
    signupBonus: SIGNUP_BONUS_CREDITS,
    dayPassPriceInr,
  };
}
