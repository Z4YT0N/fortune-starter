/**
 * Dates on documents are plain calendar days ("2026-03-31"). They never pass through `Date` in the
 * server's own time zone, which would move them by a day.
 */
export const todayIn = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const parts = (day: string) => day.split('-').map(Number) as [number, number, number];

export function addDays(day: string, count: number) {
  const [year, month, date] = parts(day);
  return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
}

/** First day of the month, `count` months away. */
export function monthStart(day: string, count = 0) {
  const [year, month] = parts(day);
  return new Date(Date.UTC(year, month - 1 + count, 1)).toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.UTC(...toUtc(to)) - Date.UTC(...toUtc(from))) / 86_400_000);
const toUtc = (day: string): [number, number, number] => {
  const [year, month, date] = parts(day);
  return [year, month - 1, date];
};

/** "31/03/2026" in every language: the order used on Saudi documents. */
export const formatDay = (day: string | null | undefined) => (day ? day.split('-').reverse().join('/') : '');

/** "31/03/2026 14:05" in the organisation's time zone. */
export function formatDateTime(value: Date | string, timeZone: string, withSeconds = false) {
  const text = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: false
  }).format(new Date(value));
  return text.replace(',', '');
}

export const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
