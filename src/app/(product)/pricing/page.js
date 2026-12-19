import PricingPage from '@/features/pricing/components/PricingPage';
import { fetchRoadmapCatalog } from '@/features/roadmaps/lib/fetchRoadmapCatalog';
import { offerLine } from '@/features/credits/lib/signupOffer';
import { getPricingConfig } from '@/features/credits/lib/pricingService';

export const revalidate = 120;

async function liveOfferLine() {
  const config = await getPricingConfig();
  const day = config.plans?.day_pass || (config.planList || []).find((plan) => plan.id === 'day_pass');
  return offerLine({
    freeCreditsEnabled: config.freeCreditsEnabled,
    signupBonus: config.signupBonus,
    dayPassPriceInr: day?.priceInr,
  });
}

export async function generateMetadata() {
  const line = await liveOfferLine();
  return {
    title: 'Plans & Pricing',
    description: `${line} The AI playlist builder is included on 3-month and 6-month plans.`,
    alternates: { canonical: '/pricing' },
    openGraph: {
      title: 'Plans & Pricing',
      description: line,
      url: '/pricing',
      type: 'website',
    },
  };
}

export default async function PricingRoute({ searchParams }) {
  const params = await searchParams;
  const subscribed = params?.subscribed === '1';
  const { roadmaps } = await fetchRoadmapCatalog();
  return <PricingPage initialRoadmaps={roadmaps} subscribed={subscribed} />;
}
