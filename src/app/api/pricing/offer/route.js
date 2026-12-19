import { NextResponse } from 'next/server';
import { getPricingConfig } from '@/features/credits/lib/pricingService';

/** Public offer numbers so guest pages match the plan checkout actually charges. */
export async function GET() {
  try {
    const config = await getPricingConfig();
    const day =
      config.plans?.day_pass ||
      (config.planList || []).find((plan) => plan.id === 'day_pass');
    return NextResponse.json({
      success: true,
      freeCreditsEnabled: config.freeCreditsEnabled !== false,
      signupBonus: config.signupBonus ?? 0,
      dayPassPriceInr: day?.priceInr ?? null,
    });
  } catch (err) {
    console.error('pricing/offer', err);
    return NextResponse.json(
      { success: false, error: 'Could not load offer' },
      { status: 500 }
    );
  }
}
