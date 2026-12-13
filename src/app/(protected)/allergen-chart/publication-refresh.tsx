'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export function PublicationRefresh({ revision }: { revision: number | null }) {
  const router = useRouter();
  useEffect(() => {
    const controller = new AbortController();
    let checking = false;
    async function check() {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const response = await fetch('/api/allergen-chart/version', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const latest = await response.json();
        if (!controller.signal.aborted && typeof latest.revision === 'number' && latest.revision > (revision ?? 0)) router.refresh();
      } catch {
        // Leave the current chart visible until a live check succeeds.
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(check, 5000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [revision, router]);
  return null;
}
