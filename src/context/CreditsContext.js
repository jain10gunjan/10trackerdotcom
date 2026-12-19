'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  CREDIT_COST,
  FREE_CREDITS_ENABLED,
  SIGNUP_BONUS_CREDITS,
} from '@/features/credits/lib/constants';
import {
  getLocalCreditBalance,
  loadCreditStore,
  saveCreditStore,
} from '@/features/credits/lib/creditLocalStore';
import {
  flushCreditSync,
  hydrateCreditsFromServer,
  registerCreditSyncLifecycle,
} from '@/features/credits/lib/creditSyncManager';
import { parseJsonResponse } from '@/lib/toastAsync';

const CreditsContext = createContext({
  loading: true,
  credits: 0,
  unlimited: false,
  freeCreditsEnabled: FREE_CREDITS_ENABLED,
  subscription: null,
  costs: CREDIT_COST,
  signupBonus: SIGNUP_BONUS_CREDITS,
  signupBonusGranted: false,
  refreshWallet: async () => {},
  applyWalletSnapshot: async () => {},
  setCreditsBalance: () => {},
  flushSync: async () => {},
  showPaywall: false,
  setShowPaywall: () => {},
});

export function useCredits() {
  return useContext(CreditsContext);
}

export function CreditsProvider({ children }) {
  const pathname = usePathname();
  const { isAuthenticated, user } = useAuth();
  const userId = user?.id;
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState(null);
  const [walletError, setWalletError] = useState(null);
  const [showPaywall, setShowPaywall] = useState(false);
  const walletSeededRef = useRef(false);

  const applyWalletSnapshot = useCallback(
    async (data) => {
      if (!isAuthenticated || !userId || !data) return;
      try {
        await hydrateCreditsFromServer(userId, {
          credits: data.credits,
          unlimited: data.unlimited,
          costs: data.costs,
        });

        const displayCredits = getLocalCreditBalance(userId);

        setWallet({
          ...data,
          credits: displayCredits,
        });
        setWalletError(null);
        walletSeededRef.current = true;
        setLoading(false);
      } catch (e) {
        if (process.env.NODE_ENV === 'development') {
          console.error('applyWalletSnapshot', e);
        }
      }
    },
    [isAuthenticated, userId]
  );

  const refreshWallet = useCallback(async (opts = {}) => {
    const force = Boolean(opts.force);
    if (!force && pathname === '/' && isAuthenticated && walletSeededRef.current) {
      return;
    }
    if (!force && pathname === '/' && isAuthenticated) {
      return;
    }
    if (!isAuthenticated || !userId) {
      setWallet(null);
      setWalletError(null);
      walletSeededRef.current = false;
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/credits/wallet', { credentials: 'include' });
      const data = await parseJsonResponse(res);
      if (data.success) {
        await hydrateCreditsFromServer(userId, {
          credits: data.credits,
          unlimited: data.unlimited,
          costs: data.costs,
        });

        const displayCredits = getLocalCreditBalance(userId);

        setWallet({
          ...data,
          credits: displayCredits,
        });
        setWalletError(null);

        if (data.signupGrant?.granted && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('credits-welcome-bonus', {
              detail: { credits: data.signupGrant.credits },
            })
          );
        }
      } else {
        setWalletError(data.error || 'Could not load wallet');
      }
    } catch (e) {
      setWalletError('Could not load wallet');
      if (process.env.NODE_ENV === 'development') {
        console.error('refreshWallet', e);
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, userId, pathname]);

  const flushSync = useCallback(async () => {
    if (!userId) return;
    const result = await flushCreditSync(userId, { force: true });
    if (result?.needsSubscription) {
      setShowPaywall(true);
    }
    if (typeof result?.credits === 'number') {
      setWallet((prev) => (prev ? { ...prev, credits: result.credits } : prev));
    }
    return result;
  }, [userId]);

  useEffect(() => {
    walletSeededRef.current = false;
  }, [userId]);

  useEffect(() => {
    refreshWallet();
  }, [refreshWallet]);

  useEffect(() => {
    if (!userId || !isAuthenticated) return undefined;
    return registerCreditSyncLifecycle(userId);
  }, [userId, isAuthenticated]);

  useEffect(() => {
    const onBalance = (e) => {
      const credits = e.detail?.credits;
      if (typeof credits !== 'number') return;
      setWallet((prev) => ({
        ...(prev || { costs: CREDIT_COST, signupBonus: SIGNUP_BONUS_CREDITS }),
        credits,
        unlimited: prev?.unlimited ?? false,
      }));
    };
    const onPaywall = () => setShowPaywall(true);
    window.addEventListener('credits-balance-updated', onBalance);
    window.addEventListener('credits-paywall-required', onPaywall);
    return () => {
      window.removeEventListener('credits-balance-updated', onBalance);
      window.removeEventListener('credits-paywall-required', onPaywall);
    };
  }, []);

  const setCreditsBalance = useCallback(
    (nextCredits) => {
      if (typeof nextCredits !== 'number' || Number.isNaN(nextCredits) || !userId) return;

      const store = loadCreditStore(userId);
      saveCreditStore(userId, { ...store, balance: Math.max(0, nextCredits) });

      setWallet((prev) => ({
        ...(prev || { costs: CREDIT_COST, signupBonus: SIGNUP_BONUS_CREDITS }),
        credits: Math.max(0, nextCredits),
        unlimited: prev?.unlimited ?? false,
      }));

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('credits-balance-updated', {
            detail: { credits: Math.max(0, nextCredits) },
          })
        );
      }
    },
    [userId]
  );

  const value = useMemo(
    () => ({
      loading,
      credits: wallet?.credits ?? (userId ? getLocalCreditBalance(userId) : 0),
      unlimited: wallet?.unlimited ?? false,
      freeCreditsEnabled: wallet?.freeCreditsEnabled ?? FREE_CREDITS_ENABLED,
      subscription: wallet?.subscription ?? null,
      costs: wallet?.costs ?? CREDIT_COST,
      signupBonus: wallet?.signupBonus ?? (FREE_CREDITS_ENABLED ? SIGNUP_BONUS_CREDITS : 0),
      signupBonusGranted: wallet?.signupBonusGranted ?? false,
      plans: wallet?.plans,
      planList: wallet?.planList,
      walletReady: Boolean(wallet) || Boolean(userId),
      walletError,
      refreshWallet,
      applyWalletSnapshot,
      setCreditsBalance,
      flushSync,
      showPaywall,
      setShowPaywall,
    }),
    [loading, wallet, walletError, refreshWallet, applyWalletSnapshot, setCreditsBalance, flushSync, showPaywall, userId]
  );

  return (
    <CreditsContext.Provider value={value}>{children}</CreditsContext.Provider>
  );
}
