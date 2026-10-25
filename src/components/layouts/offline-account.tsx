'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { activatePlanAccount } from '@/lib/layouts/offline';
const Account = createContext('');
export const usePlanAccount = () => useContext(Account);
export function PlanAccount({ accountId, children }: { accountId: string; children: React.ReactNode }) {
  const [active, setActive] = useState('');
  useEffect(() => {
    let cancelled = false;
    activatePlanAccount(accountId).then(() => { if (!cancelled) setActive(accountId); }).catch(() => { if (!cancelled) setActive(accountId); });
    return () => { cancelled = true; };
  }, [accountId]);
  return <Account.Provider value={active}>{children}</Account.Provider>;
}
export function useConnection() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update(); window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return online;
}
