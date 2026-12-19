'use client';

import LegalTermsCheckbox from '@/features/legal/components/LegalTermsCheckbox';

export default function PricingTermsCheckbox({
  termsAccepted,
  onTermsChange,
  termsVersion,
  id = 'pricing-terms-checkbox',
}) {
  return (
    <LegalTermsCheckbox
      id={id}
      checked={termsAccepted}
      onChange={onTermsChange}
      termsVersion={termsVersion}
      openInNewTab
      className="bg-white"
    />
  );
}
