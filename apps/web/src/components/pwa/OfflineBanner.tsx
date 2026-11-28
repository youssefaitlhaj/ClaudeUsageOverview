'use client';

import { useSyncExternalStore } from 'react';
import { formatRelative } from '@/lib/format';

function subscribe(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

/** Shows when the device is offline, with the age of the data on screen. */
export function OfflineBanner({ renderedAt }: { renderedAt: string }) {
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
  if (!offline) return null;
  return (
    <div className="pill stale offline" role="status">
      <span className="dot" />
      Offline. Showing data from {formatRelative(new Date(renderedAt))}
    </div>
  );
}
