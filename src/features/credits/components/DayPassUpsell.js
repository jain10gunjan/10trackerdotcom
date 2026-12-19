'use client';

import Link from 'next/link';
import { useCredits } from '@/context/CreditsContext';
import { dayPassCta } from '@/features/credits/lib/signupOffer';
import { useOfferConfig } from '@/features/credits/lib/useOfferConfig';

export default function DayPassUpsell({ message }) {
  const { unlimited, loading } = useCredits();
  const { dayPassPriceInr } = useOfferConfig();
  if (loading || unlimited) return null;

  const text = typeof message === 'function' ? message(dayPassPriceInr) : message;

  return (
    <div className="mt-4 rounded-2xl border border-neutral-200 bg-white px-4 py-3.5 sm:px-5">
      <p className="text-sm text-neutral-700 leading-relaxed">{text}</p>
      <Link
        href="/pricing"
        className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl bg-neutral-900 px-4 text-sm font-semibold text-white hover:bg-neutral-800"
      >
        {dayPassCta(dayPassPriceInr)}
      </Link>
    </div>
  );
}
