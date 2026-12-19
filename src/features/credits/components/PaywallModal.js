'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { X, Sparkles } from 'lucide-react';
import { useCredits } from '@/context/CreditsContext';
import { SUBSCRIPTION_PLANS } from '@/features/credits/lib/constants';
import { offerLine } from '@/features/credits/lib/signupOffer';
import { useCheckoutTerms } from '@/features/credits/lib/useCheckoutTerms';
import { useOfferConfig } from '@/features/credits/lib/useOfferConfig';
import SubscriptionCheckout from '@/features/credits/components/SubscriptionCheckout';
import PricingTermsCheckbox from '@/features/credits/components/PricingTermsCheckbox';

export default function PaywallModal() {
  const {
    showPaywall,
    setShowPaywall,
    freeCreditsEnabled,
    planList,
    refreshWallet,
  } = useCredits();
  const offer = useOfferConfig();
  const { termsAccepted, setTermsAccepted, termsVersion } = useCheckoutTerms();

  useEffect(() => {
    if (!showPaywall) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setShowPaywall(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showPaywall, setShowPaywall]);

  useEffect(() => {
    if (!showPaywall) return;
    refreshWallet();
  }, [showPaywall, refreshWallet]);

  if (!showPaywall) return null;

  const payToPlay = freeCreditsEnabled === false;
  const catalog = planList?.length ? planList : Object.values(SUBSCRIPTION_PLANS);
  const dayPass = catalog.find((plan) => plan.id === 'day_pass' && plan.isActive !== false);
  const quarter = catalog.find((plan) => plan.id === 'three_months' && plan.isActive !== false);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paywall-title"
    >
      <div className="relative w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-neutral-200 bg-white shadow-xl p-6 sm:p-8 max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => setShowPaywall(false)}
          className="absolute top-4 right-4 p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4 pr-8">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
            <Sparkles className="w-6 h-6 text-amber-700" />
          </div>
          <div>
            <h2 id="paywall-title" className="text-xl font-semibold text-neutral-900">
              {payToPlay ? 'A plan unlocks this' : 'Free questions used up'}
            </h2>
            <p className="text-sm text-neutral-600">
              {offerLine(offer)}
            </p>
          </div>
        </div>

        <p className="text-sm text-neutral-600 mb-4 leading-relaxed">
          Practice and mock tests continue on a plan. Payments go through Razorpay. Nothing
          renews on its own.
        </p>

        <PricingTermsCheckbox
          id="paywall-terms-checkbox"
          termsAccepted={termsAccepted}
          onTermsChange={setTermsAccepted}
          termsVersion={termsVersion}
        />

        <div className="mt-4 space-y-3">
          {dayPass ? (
            <SubscriptionCheckout planId="day_pass" termsAccepted={termsAccepted} />
          ) : null}
          {quarter ? (
            <SubscriptionCheckout
              planId="three_months"
              termsAccepted={termsAccepted}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-3 font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 disabled:opacity-50"
            />
          ) : null}
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <Link
            href="/pricing"
            onClick={() => setShowPaywall(false)}
            className="w-full text-center text-sm font-medium text-neutral-700 hover:text-neutral-900 py-2"
          >
            See all plans
          </Link>
          <button
            type="button"
            onClick={() => setShowPaywall(false)}
            className="w-full text-sm text-neutral-500 hover:text-neutral-800 py-2"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}
