import { daysFromToday } from '@/format';

/** Wie viele Tage bis zum nächsten Geburtstag und wie alt man dann wird. */
export function nextBirthday(
  birthday: string,
  today: Date = new Date(),
): { days: number; age: number } | null {
  const match = /^(\d{4})-(\d{2}-\d{2})$/.exec(birthday);
  if (!match) return null;
  const born = Number(match[1]);
  const day = match[2] ?? '';
  let year = today.getFullYear();
  // Am 29. Februar Geborene feiern in anderen Jahren am 1. März (Date.UTC rollt über)
  let days = daysFromToday(`${String(year)}-${day}`, today);
  if (days < 0) days = daysFromToday(`${String(++year)}-${day}`, today);
  const age = year - born;
  return age < 0 ? null : { days, age };
}
