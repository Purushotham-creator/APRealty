const DAYS_IN_CADENCE = [1, 3, 7];

function normalizeIndianPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(national) ? `+91${national}` : '';
}

function extractIndianPhoneNumbers(text) {
  const phones = [];
  const seen = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const matches = line.match(/\+?\d[\d ().-]{7,20}\d/g) || [];
    for (const match of matches) {
      const phone = normalizeIndianPhone(match);
      if (phone && !seen.has(phone)) {
        seen.add(phone);
        phones.push(phone);
      }
    }
  }
  return phones;
}

function createFollowUpReminders(firstAttempt, idPrefix = 'cadence') {
  const start = new Date(firstAttempt);
  if (Number.isNaN(start.getTime())) return [];
  return DAYS_IN_CADENCE.map(day => {
    const due = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, 10, 0, 0, 0);
    return {
      id: `${idPrefix}-${day}`,
      label: `Day ${day} follow-up`,
      scheduledAt: due.toISOString(),
      status: 'pending'
    };
  });
}

function updateCallReminders({ outcome, reminders = [], cadenceStartedAt = '', doNotCall = false, now = new Date(), idPrefix = 'cadence' }) {
  if (doNotCall || (outcome && outcome !== 'No answer')) {
    return { cadenceStartedAt: '', reminders: [], started: false };
  }
  if (outcome !== 'No answer') return { cadenceStartedAt, reminders, started: false };
  if (!cadenceStartedAt) {
    return {
      cadenceStartedAt: now.toISOString(),
      reminders: createFollowUpReminders(now, idPrefix),
      started: true
    };
  }
  const nextReminder = reminders.find(reminder => reminder.status === 'pending');
  const updated = nextReminder
    ? reminders.map(reminder => reminder.id === nextReminder.id ? {...reminder,status:'done',completedAt:now.toISOString()} : reminder)
    : reminders;
  return { cadenceStartedAt, reminders: updated, started: false };
}

function getLocalDateTime(dateValue) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return String(dateValue || '');
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

module.exports = {
  createFollowUpReminders,
  extractIndianPhoneNumbers,
  getLocalDateTime,
  normalizeIndianPhone,
  updateCallReminders
};
