'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useCredits } from '@/context/CreditsContext';
import { useProfileGate } from '@/context/ProfileGateContext';
import { getSafeRedirect } from '@/lib/safeRedirect';
import { buildProfileSetupHref } from '@/lib/profileGatePaths';
import SubscriptionCheckout from '@/features/credits/components/SubscriptionCheckout';
import PricingTermsCheckbox from '@/features/credits/components/PricingTermsCheckbox';
import GoogleAuthButton from '@/features/auth/components/GoogleAuthButton';
import {
  buildWelcomeHref,
  continueFreeLabel,
  hasSeenSignupOffer,
  markSignupOfferSeen,
  offerLine,
} from '@/features/credits/lib/signupOffer';
import { useCheckoutTerms } from '@/features/credits/lib/useCheckoutTerms';
import { useOfferConfig } from '@/features/credits/lib/useOfferConfig';

function Continuing() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 text-sm text-neutral-500">
      Taking you to the right place…
    </div>
  );
}

export default function WelcomeOffer() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = useMemo(
    () => getSafeRedirect(searchParams.get('redirect')) || '/',
    [searchParams]
  );
  const { isAuthenticated, loading: authLoading, signInWithGoogle } = useAuth();
  const { unlimited, loading: creditsLoading } = useCredits();
  const { signupBonus, freeCreditsEnabled, dayPassPriceInr } = useOfferConfig();
  const { needsProfileCompletion, loading: profileLoading } = useProfileGate();
  const { termsAccepted, setTermsAccepted, termsVersion } = useCheckoutTerms();
  const [leaving, setLeaving] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [seenOffer, setSeenOffer] = useState(false);

  const nextPath = needsProfileCompletion ? buildProfileSetupHref(redirect) : redirect;

  useEffect(() => {
    setSeenOffer(hasSeenSignupOffer());
    setStorageReady(true);
  }, []);

  useEffect(() => {
    if (!storageReady || authLoading || !isAuthenticated || leaving) return;
    if (profileLoading) return;
    if (seenOffer) {
      setLeaving(true);
      router.replace(nextPath);
      return;
    }
    if (creditsLoading) return;
    if (unlimited) {
      markSignupOfferSeen();
      setLeaving(true);
      router.replace(nextPath);
    }
  }, [
    storageReady,
    authLoading,
    isAuthenticated,
    profileLoading,
    creditsLoading,
    unlimited,
    seenOffer,
    nextPath,
    router,
    leaving,
  ]);

  const leave = () => {
    markSignupOfferSeen();
    setLeaving(true);
    router.replace(nextPath);
  };

  const showSpinner =
    !storageReady ||
    authLoading ||
    leaving ||
    (isAuthenticated &&
      (profileLoading || seenOffer || creditsLoading || unlimited));

  if (showSpinner) return <Continuing />;

  const line = offerLine({ freeCreditsEnabled, signupBonus, dayPassPriceInr });

  return (
    <div className="min-h-[80vh] bg-neutral-50 px-4 py-16 sm:py-24">
      <div className="mx-auto max-w-lg rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
          Start on 10Tracker
        </p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
          {line}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-neutral-600">
          A plan removes the question limit on practice and mock tests.
          The 3-month plan also includes the AI playlist builder.
        </p>

        {isAuthenticated ? (
          <>
            <div className="mt-6">
              <PricingTermsCheckbox
                id="welcome-terms-checkbox"
                termsAccepted={termsAccepted}
                onTermsChange={setTermsAccepted}
                termsVersion={termsVersion}
              />
            </div>
            <div className="mt-4 space-y-3">
              <SubscriptionCheckout
                planId="day_pass"
                termsAccepted={termsAccepted}
                onCheckoutStart={markSignupOfferSeen}
              />
              <SubscriptionCheckout
                planId="three_months"
                termsAccepted={termsAccepted}
                onCheckoutStart={markSignupOfferSeen}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-3 font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 disabled:opacity-50"
              />
            </div>
            <button
              type="button"
              onClick={leave}
              className="mt-4 w-full py-2.5 text-sm font-medium text-neutral-500 hover:text-neutral-800"
            >
              {freeCreditsEnabled ? continueFreeLabel(signupBonus) : 'Continue without a plan'}
            </button>
          </>
        ) : (
          <div className="mt-6">
            <GoogleAuthButton
              onClick={async () => {
                setGoogleLoading(true);
                try {
                  await signInWithGoogle({ redirectUrl: buildWelcomeHref(redirect) });
                } catch (err) {
                  console.error('Google sign-in failed:', err);
                  setGoogleLoading(false);
                }
              }}
              loading={googleLoading}
              loadingLabel="Signing in…"
              label="Continue with Google"
            />
          </div>
        )}
      </div>
    </div>
  );
}
