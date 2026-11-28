'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/** Registers the service worker in production; clears saved pages on the sign-in screen. */
export function RegisterSW() {
  const path = usePathname();
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
  }, []);
  useEffect(() => {
    if (path === '/login' && 'serviceWorker' in navigator) navigator.serviceWorker.controller?.postMessage('clear-pages');
  }, [path]);
  return null;
}
