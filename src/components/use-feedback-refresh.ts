'use client';

import { useEffect, useState } from 'react';
import { feedbackChanged } from '@/lib/feedback-shared';

export function useFeedbackRefresh<T>(url: string | null) {
  const [snapshot, setSnapshot] = useState<{ url: string; data: T }>();
  useEffect(() => {
    if (!url) return;
    let current: AbortController | undefined;
    async function refresh() {
      if (document.visibilityState !== 'visible') return;
      current?.abort();
      const request = new AbortController();
      current = request;
      try {
        const response = await fetch(url!, { cache: 'no-store', signal: request.signal });
        if (!response.ok) return;
        const data: T = await response.json();
        if (!request.signal.aborted) setSnapshot({ url: url!, data });
      } catch {
        // Keep the last successful result during temporary connectivity loss.
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 10_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(feedbackChanged, refresh);
    return () => {
      current?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(feedbackChanged, refresh);
    };
  }, [url]);
  return snapshot?.url === url ? snapshot.data : undefined;
}
