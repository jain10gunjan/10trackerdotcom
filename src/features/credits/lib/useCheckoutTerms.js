'use client';

import { useEffect, useState } from 'react';
import { useProfileGate } from '@/context/ProfileGateContext';
import { hasCurrentTermsAcceptance } from '@/lib/userProfile';

/** Terms already accepted on the profile count. Otherwise the checkbox starts clear. */
export function useCheckoutTerms() {
  const { profile } = useProfileGate();
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsVersion, setTermsVersion] = useState('');

  useEffect(() => {
    if (profile && hasCurrentTermsAcceptance(profile)) {
      setTermsAccepted(true);
    }
  }, [profile]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/billing/legal')
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data.success && data.termsVersion) {
          setTermsVersion(data.termsVersion);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return { termsAccepted, setTermsAccepted, termsVersion };
}
