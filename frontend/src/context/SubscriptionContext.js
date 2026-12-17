/**
 * Sneakr.lab - DATASTALGO
 * Subscription feature gating: free vs premium (synced with backend)
 */

import { createContext, useContext, useState, useEffect } from 'react';
import { useUser } from './UserContext';
import { getSubscription } from '../services/api';

const FREE_SAVED_DESIGNS_LIMIT = 2;

const SubscriptionContext = createContext(null);

export function SubscriptionProvider({ children }) {
  const { user, token } = useUser();
  const [tier, setTier] = useState('free');
  const [loading, setLoading] = useState(false);

  const userId = user?.id;
  const profileTier = user?.subscription;
  useEffect(() => {
    if (!userId || !token) {
      setTier('free');
      setLoading(false);
      return;
    }
    let active = true;
    let timer;
    async function refresh() {
      clearTimeout(timer);
      setLoading(true);
      try {
        const data = await getSubscription();
        if (!active) return;
        setTier(data.tier);
        const remaining = Date.parse(data.ends_at) - Date.now();
        if (remaining > 0) {
          timer = setTimeout(refresh, Math.min(remaining + 1000, 2147483647));
        }
      } catch {
        if (active) setTier('free');
      } finally {
        if (active) setLoading(false);
      }
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [userId, token, profileTier]);

  const value = {
    tier,
    setTier,
    canExportHD: () => tier === 'premium',
    canRemoveWatermark: () => tier === 'premium',
    canUseUnlimitedColors: () => tier === 'premium',
    canUsePremiumMaterials: () => tier === 'premium',
    canAccessAllModels: () => tier === 'premium',
    canDuplicateDesigns: () => tier === 'premium',
    loading
  };

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error('useSubscription must be used within SubscriptionProvider');
  return ctx;
}

export { FREE_SAVED_DESIGNS_LIMIT };
