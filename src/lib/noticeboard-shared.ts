export const noticeCategories = {
  GENERAL_NEWS: 'General News',
  MENU_UPDATE: 'Menu Update',
  KITCHEN_UPDATE: 'Kitchen Update',
  TEAM_NEWS: 'Team News',
  IMPORTANT: 'Important',
} as const;

export const noticeDate = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London',
});

export const noticeChanged = 'cocotte-notice-changed';
export const noticeFileLimit = 4 * 1024 * 1024;
