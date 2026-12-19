'use client';

import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { useOfferConfig } from '@/features/credits/lib/useOfferConfig';

export default function WelcomeBonusToast() {
  const { dayPassPriceInr } = useOfferConfig();

  useEffect(() => {
    const onBonus = (e) => {
      const credits = e.detail?.credits;
      toast.success(
        credits != null
          ? `Welcome! ${credits} free questions added. Then ₹${dayPassPriceInr} for 24 hours of unlimited.`
          : `Welcome! Free questions added. Then ₹${dayPassPriceInr} for 24 hours of unlimited.`,
        { duration: 5000 }
      );
    };
    window.addEventListener('credits-welcome-bonus', onBonus);
    return () => window.removeEventListener('credits-welcome-bonus', onBonus);
  }, [dayPassPriceInr]);
  return null;
}
