const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createFollowUpReminders,
  extractIndianPhoneNumbers,
  normalizeIndianPhone,
  updateCallReminders
} = require('./leadWorkflow');

test('normalizes Indian mobile numbers with or without country code', () => {
  assert.equal(normalizeIndianPhone('94407 13546'), '+919440713546');
  assert.equal(normalizeIndianPhone('+91 94407 13546'), '+919440713546');
  assert.equal(normalizeIndianPhone('1234567890'), '');
});

test('extracts unique valid Indian numbers from OCR lines', () => {
  const text = '+91 94407 13546\n94407 22729\n+91 94407 13546\n1234567890';
  assert.deepEqual(extractIndianPhoneNumbers(text), ['+919440713546', '+919440722729']);
});

test('creates day 1, 3, and 7 reminders at 10 AM local time', () => {
  const start = new Date(2026, 11, 11, 15, 30, 0);
  const reminders = createFollowUpReminders(start, 'lead-1');
  assert.deepEqual(reminders.map(item => item.label), ['Day 1 follow-up', 'Day 3 follow-up', 'Day 7 follow-up']);
  assert.deepEqual(reminders.map(item => {
    const date = new Date(item.scheduledAt);
    return [date.getDate(), date.getHours(), date.getMinutes()];
  }), [[12, 10, 0], [14, 10, 0], [18, 10, 0]]);
});

test('advances unanswered calls and clears the cadence after contact or opt-out', () => {
  const firstAttempt = new Date(2026, 11, 11, 15, 30, 0);
  const first = updateCallReminders({outcome:'No answer',now:firstAttempt,idPrefix:'lead-1'});
  assert.equal(first.started, true);
  assert.deepEqual(first.reminders.map(item=>item.status), ['pending','pending','pending']);

  const second = updateCallReminders({
    outcome:'No answer',
    reminders:first.reminders,
    cadenceStartedAt:first.cadenceStartedAt,
    now:new Date(2026, 11, 12, 10, 5, 0)
  });
  assert.deepEqual(second.reminders.map(item=>item.status), ['done','pending','pending']);

  const connected = updateCallReminders({outcome:'Connected',reminders:second.reminders,cadenceStartedAt:second.cadenceStartedAt});
  const optedOut = updateCallReminders({reminders:second.reminders,cadenceStartedAt:second.cadenceStartedAt,doNotCall:true});
  assert.deepEqual(connected.reminders, []);
  assert.deepEqual(optedOut.reminders, []);
});
