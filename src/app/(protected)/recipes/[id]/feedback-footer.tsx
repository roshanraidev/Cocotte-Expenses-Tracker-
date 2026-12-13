'use client';

import { useId, useRef, useState } from 'react';
import { Flag } from 'lucide-react';
import { useFeedbackRefresh } from '@/components/use-feedback-refresh';
import { feedbackChanged, feedbackLabels, feedbackMessageLimit, type FeedbackSnapshot } from '@/lib/feedback-shared';
import { sendRecipeFeedback } from '../../admin/recipe-feedback/actions';

const label = { OPEN: 'Issue reported', IN_REVIEW: 'Under review', RESOLVED: 'Verified and resolved' };

export function FeedbackFooter({ recipeId }: { recipeId: string }) {
  const snapshot = useFeedbackRefresh<FeedbackSnapshot>('/api/recipe-feedback?recipe=' + encodeURIComponent(recipeId));
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const requestId = useRef<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const status = snapshot?.status;
  const flagLabel = status ? label[status] : 'Report issue';

  function close() {
    setOpen(false);
    setMessage('');
    setError('');
    requestId.current = null;
    trigger.current?.focus({ preventScroll: true });
  }

  return <footer className="recipe-feedback-footer">
    <div className="flex flex-wrap items-center gap-x-3">
      <span>Something missing or incorrect?</span>
      <button ref={trigger} type="button" className="feedback-flag" data-status={status ?? 'OPEN'}
        aria-expanded={open} aria-controls={panelId} onClick={() => {
          if (open) { if (!sending) close(); return; }
          setSent(false);
          setOpen(true);
        }}>
        <Flag size={15} aria-hidden="true" /> {flagLabel}
      </button>
    </div>
    {sent && <p role="status" className="mt-1">Thank you. Your report was sent.</p>}
    <div id={panelId} hidden={!open}>
      {open && <>
        {status === 'RESOLVED' && <p className="mt-2">Previous reports were resolved. You can report a new issue below.</p>}
        <form className="mt-2 space-y-2" onSubmit={async event => {
          event.preventDefault();
          if (sending) return;
          requestId.current ??= crypto.randomUUID();
          setSending(true);
          setError('');
          try {
            const result = await sendRecipeFeedback({ recipeId, requestId: requestId.current, message });
            if (result.error) { setError(result.error); return; }
            close();
            setSent(true);
            window.dispatchEvent(new Event(feedbackChanged));
          } catch {
            setError('Could not send your report. Try again.');
          } finally {
            setSending(false);
          }
        }}>
          <label className="sr-only" htmlFor={panelId + '-message'}>Describe the recipe issue</label>
          <textarea id={panelId + '-message'} className="feedback-textarea" rows={3} required maxLength={feedbackMessageLimit}
            placeholder="Describe what is missing or incorrect in this recipe..." value={message} disabled={sending}
            onChange={event => { setMessage(event.target.value); requestId.current = null; }} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" disabled={sending} onClick={close}>Cancel</button>
            <button className="btn" disabled={sending || !message.trim()}>{sending ? 'Sending…' : 'Send report'}</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
        {!!snapshot?.own.length && <section className="mt-4" aria-label="Your recipe reports">
          <h2 className="font-semibold">Your reports</h2>
          <ul className="feedback-own-list">
            {snapshot.own.map(report => <li key={report.id}>
              <p className="font-semibold">{feedbackLabels[report.status]}</p>
              <p className="feedback-message">{report.message}</p>
              {report.resolution && <p className="feedback-message"><strong>Resolution</strong> · {report.resolution}</p>}
            </li>)}
          </ul>
        </section>}
      </>}
    </div>
  </footer>;
}
