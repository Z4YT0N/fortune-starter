import { addDays, isDay, monthStart } from '@/lib/dates';

export type Period = { from: string; to: string };
export const PRESETS = ['this_month', 'last_month', 'this_quarter', 'last_quarter', 'this_year', 'last_12_months'] as const;
export type Preset = (typeof PRESETS)[number];

const lastDay = (day: string) => addDays(monthStart(day, 1), -1);

export function presetPeriod(preset: Preset, today: string): Period {
  const month = Number(today.slice(5, 7)) - 1;
  const quarter = monthStart(today, -(month % 3));
  switch (preset) {
    case 'this_month':
      return { from: monthStart(today), to: lastDay(today) };
    case 'last_month':
      return { from: monthStart(today, -1), to: addDays(monthStart(today), -1) };
    case 'this_quarter':
      return { from: quarter, to: lastDay(monthStart(quarter, 2)) };
    case 'last_quarter':
      return { from: monthStart(quarter, -3), to: addDays(quarter, -1) };
    case 'this_year':
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case 'last_12_months':
      return { from: monthStart(today, -11), to: lastDay(today) };
  }
}

/** The period in the address, or the last twelve months. At most ten years, so a typo cannot ask for a century. */
export function readPeriod(search: Record<string, unknown>, today: string): Period {
  const { from, to } = search;
  if (typeof from === 'string' && typeof to === 'string' && isDay(from) && isDay(to) && from <= to && Number(to.slice(0, 4)) - Number(from.slice(0, 4)) <= 10)
    return { from, to };
  return presetPeriod('last_12_months', today);
}

export const presetOf = (period: Period, today: string) =>
  PRESETS.find((preset) => {
    const other = presetPeriod(preset, today);
    return other.from === period.from && other.to === period.to;
  });
