import {
  FREE_CREDITS_ENABLED,
  SIGNUP_BONUS_CREDITS,
  SUBSCRIPTION_PLANS,
} from '@/features/credits/lib/constants';

export const SIGNUP_OFFER_STORAGE_KEY = '10tracker_signup_offer_seen';

function dayPassPrice(dayPassPriceInr) {
  const price = Number(dayPassPriceInr);
  return price > 0 ? price : SUBSCRIPTION_PLANS.day_pass.priceInr;
}

export function offerLine({
  freeCreditsEnabled = FREE_CREDITS_ENABLED,
  signupBonus = SIGNUP_BONUS_CREDITS,
  dayPassPriceInr = SUBSCRIPTION_PLANS.day_pass.priceInr,
} = {}) {
  const price = dayPassPrice(dayPassPriceInr);
  const bonus = Number(signupBonus) || 0;
  if (!freeCreditsEnabled || bonus <= 0) {
    return `Unlimited practice starts at ₹${price} for 24 hours.`;
  }
  return `${bonus} free questions, then ₹${price} for 24 hours.`;
}

export function dayPassCta(dayPassPriceInr = SUBSCRIPTION_PLANS.day_pass.priceInr) {
  const price = dayPassPrice(dayPassPriceInr);
  return `Unlock unlimited — ₹${price} for 24 hours`;
}

export function continueFreeLabel(signupBonus = SIGNUP_BONUS_CREDITS) {
  const bonus = Number(signupBonus) || 0;
  if (bonus <= 0) return 'Continue without a plan';
  return `Continue with ${bonus} free questions`;
}

export function hasSeenSignupOffer() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIGNUP_OFFER_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSignupOfferSeen() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIGNUP_OFFER_STORAGE_KEY, '1');
  } catch {
    // Private mode can block storage. The offer can show again next visit.
  }
}

/** One screen after sign-in. `returnPath` is where Continue goes. */
export function buildWelcomeHref(returnPath = '/') {
  const raw = String(returnPath || '/');
  const path = raw.split('?')[0].split('#')[0];
  const safe = path === '/welcome' ? '/' : raw || '/';
  return `/welcome?redirect=${encodeURIComponent(safe)}`;
}
