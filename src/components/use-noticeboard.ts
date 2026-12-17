'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { noticeChanged } from '@/lib/noticeboard-shared';

type Status = { unread: number; latest: { id: string; title: string; urgent: boolean } | null };

export function useNoticeboard(path: string) {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [notice, setNotice] = useState<Status['latest']>(null);
  const refreshPage = useEffectEvent(() => {
    if (path === '/noticeboard') router.refresh();
  });

  useEffect(() => {
    let request: AbortController | undefined;
    let pendingPublication = false;
    let latestId: string | undefined;
    let toast: number | undefined;
    const events = new EventSource('/api/noticeboard/events');
    async function refresh(published = false, updatePage = false) {
      pendingPublication ||= published;
      request?.abort();
      const active = new AbortController();
      request = active;
      try {
        const response = await fetch('/api/noticeboard', { cache: 'no-store', signal: active.signal });
        if (!response.ok) return;
        const status: Status = await response.json();
        if (active.signal.aborted) return;
        setUnread(status.unread);
        if (pendingPublication && status.latest && status.latest.id !== latestId) {
          setNotice(status.latest);
          window.clearTimeout(toast);
          toast = window.setTimeout(() => setNotice(null), status.latest.urgent ? 14000 : 6500);
        }
        pendingPublication = false;
        latestId = status.latest?.id;
        if (updatePage) refreshPage();
      } catch {
        // EventSource reconnects when the network becomes available.
      }
    }
    const sync = () => { void refresh(false, true); };
    events.onmessage = event => { void refresh(event.data === 'published', true); };
    window.addEventListener(noticeChanged, sync);
    void refresh();
    return () => {
      events.close();
      request?.abort();
      window.clearTimeout(toast);
      window.removeEventListener(noticeChanged, sync);
    };
  }, []);
  return { unread, notice, dismiss: () => setNotice(null) };
}
