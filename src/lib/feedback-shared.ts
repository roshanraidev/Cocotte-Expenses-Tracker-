export const feedbackLabels = { OPEN: 'Open', IN_REVIEW: 'Under review', RESOLVED: 'Resolved' } as const;
export type FeedbackStatus = keyof typeof feedbackLabels;

export type FeedbackSnapshot = {
  status: FeedbackStatus | null;
  own: { id: string; status: FeedbackStatus; message: string; resolution: string | null; submittedAt: string }[];
};

export const feedbackChanged = 'cocotte:feedback-changed';
export const feedbackMessageLimit = 1500;
export const resolutionLimit = 1000;
