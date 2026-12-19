'use client';

import { offerLine } from '@/features/credits/lib/signupOffer';
import { useOfferConfig } from '@/features/credits/lib/useOfferConfig';

export default function OfferLineText() {
  const offer = useOfferConfig();
  if (!offer.ready) return null;
  return offerLine(offer);
}
