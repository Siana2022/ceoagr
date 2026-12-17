export const reminderKey = (...parts: string[]) => `rule:${parts.join(":")}`;

// Someone who books inside the reminder window has just been told the time:
// reminding them minutes later would be noise.
export function appointmentReminderDue(a: { starts_at: string; created_at: string }, offsetHours: number, now: number) {
  const start = Date.parse(a.starts_at);
  const remindAt = start - offsetHours * 3_600_000;
  return now < start && now >= remindAt && Date.parse(a.created_at) < remindAt;
}
