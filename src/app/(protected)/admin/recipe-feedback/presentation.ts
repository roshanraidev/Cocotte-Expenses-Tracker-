const formatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London',
});

export function feedbackDate(date: Date) {
  return formatter.format(date);
}
