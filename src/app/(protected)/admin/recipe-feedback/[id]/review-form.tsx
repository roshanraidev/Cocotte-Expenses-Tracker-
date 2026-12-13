'use client';

import { useActionState, useState } from 'react';
import { feedbackChanged, resolutionLimit, type FeedbackStatus } from '@/lib/feedback-shared';
import { changeRecipeFeedback } from '../actions';

const next = { OPEN: 'IN_REVIEW', IN_REVIEW: 'RESOLVED', RESOLVED: 'OPEN' };
const button = { OPEN: 'Mark under review', IN_REVIEW: 'Verify and resolve', RESOLVED: 'Reopen report' };

export function FeedbackReviewForm({ id, revision, status }: { id: string; revision: number; status: FeedbackStatus }) {
  const [resolution, setResolution] = useState('');
  const [result, action, pending] = useActionState(async (previous: { error: string }, form: FormData) => {
    const result = await changeRecipeFeedback(previous, form);
    if (!result.error) window.dispatchEvent(new Event(feedbackChanged));
    return result;
  }, { error: '' });
  return <form action={action} className="space-y-3">
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="revision" value={revision} />
    <input type="hidden" name="status" value={next[status]} />
    {status === 'IN_REVIEW' && <label className="block">
      Resolution message
      <textarea className="feedback-textarea" name="resolution" required maxLength={resolutionLimit} rows={3} readOnly={pending} value={resolution}
        onChange={event => setResolution(event.target.value)} />
    </label>}
    <button className={status === 'RESOLVED' ? 'btn btn-secondary' : 'btn'} disabled={pending}>{button[status]}</button>
    {result.error && <p role="alert">{result.error}</p>}
  </form>;
}
