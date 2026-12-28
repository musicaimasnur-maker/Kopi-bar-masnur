import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000; // Check for published updates every 5 minutes

export function useAutoUpdate() {
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const hadController = !!navigator.serviceWorker.controller;
    let refreshing = false;
    let registrationRef: ServiceWorkerRegistration | undefined;

    const checkNow = () => {
      if (registrationRef && navigator.onLine) {
        registrationRef.update().catch(() => {
          // Ignore transient offline/network errors during update polling
        });
      }
    };

    const updateSW = registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        registrationRef = registration;
        // Proactively check immediately after registration
        checkNow();
      },
      onNeedRefresh() {
        // Trigger automatic background activation & seamless reload
        setIsUpdating(true);
        void updateSW(true);
      },
    });

    const handleControllerChange = () => {
      // Only reload when upgrading from an already-installed previous SW version
      if (!hadController || refreshing) return;
      refreshing = true;
      setIsUpdating(true);
      window.setTimeout(() => {
        window.location.reload();
      }, 1200);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkNow();
      }
    };

    const intervalId = window.setInterval(checkNow, UPDATE_CHECK_INTERVAL_MS);
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', checkNow);

    return () => {
      window.clearInterval(intervalId);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', checkNow);
    };
  }, []);

  return { isUpdating };
}
