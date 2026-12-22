import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

interface NetworkContextValue {
  isOnline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (val: boolean) => void;
  effectiveOnline: boolean;
  justRestored: boolean;
  lastServerCheckpoint: string | null;
  setLastServerCheckpoint: (ts: string | null) => void;
}

const NetworkContext = createContext<NetworkContextValue | null>(null);

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [simulatedOffline, setSimulatedOfflineState] = useState(false);
  const [justRestored, setJustRestored] = useState(false);
  const [lastServerCheckpoint, setLastServerCheckpoint] = useState<string | null>(null);

  const effectiveOnline = isOnline && !simulatedOffline;

  const triggerRestored = useCallback(() => {
    setJustRestored(true);
    setTimeout(() => setJustRestored(false), 3500);
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (!simulatedOffline) triggerRestored();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [simulatedOffline, triggerRestored]);

  const setSimulatedOffline = (val: boolean) => {
    setSimulatedOfflineState(val);
    if (!val && isOnline) triggerRestored();
  };

  return (
    <NetworkContext.Provider
      value={{
        isOnline,
        simulatedOffline,
        setSimulatedOffline,
        effectiveOnline,
        justRestored,
        lastServerCheckpoint,
        setLastServerCheckpoint,
      }}
    >
      {children}
    </NetworkContext.Provider>
  );
}

export function useNetwork() {
  const ctx = useContext(NetworkContext);
  if (!ctx) throw new Error('useNetwork must be used inside NetworkProvider');
  return ctx;
}
