import { getSafeRedirect } from '@/lib/safeRedirect';
import { buildProfileSetupHref } from '@/lib/profileGatePaths';
import { buildWelcomeHref, hasSeenSignupOffer } from '@/features/credits/lib/signupOffer';

/**
 * After sign-in, show the one-time offer, then send incomplete profiles to /profile.
 */
export async function resolvePostAuthRedirect(redirectUrl = '/') {
  const safe = getSafeRedirect(redirectUrl) || '/';
  const path = safe.split('?')[0];
  if (path !== '/welcome' && !hasSeenSignupOffer()) {
    return buildWelcomeHref(safe);
  }

  try {
    const res = await fetch('/api/user/profile', { credentials: 'include' });
    const data = await res.json();
    if (data.success && data.needsProfile) {
      return buildProfileSetupHref(safe);
    }
  } catch {
    // fall through to original destination
  }
  return safe;
}
