import { offerLine } from '@/features/credits/lib/signupOffer';
import { getPricingConfig } from '@/features/credits/lib/pricingService';

export async function generateMetadata() {
  const config = await getPricingConfig();
  const day = config.plans?.day_pass || (config.planList || []).find((plan) => plan.id === 'day_pass');
  const line = offerLine({
    freeCreditsEnabled: config.freeCreditsEnabled,
    signupBonus: config.signupBonus,
    dayPassPriceInr: day?.priceInr,
  });
  return {
    title: 'Plans & Pricing | 10Tracker',
    description: `${line} Practice plans do not auto-renew.`,
    openGraph: {
      title: 'Plans & Pricing | 10Tracker',
      description: line,
      type: 'website',
    },
  };
}

export default function PricingLayout({ children }) {
  return children;
}
