import { describe, expect, it } from 'vitest';
import { isDay, monthsBetween } from '@/lib/dates';
import { presetPeriod, presetOf, readPeriod } from '@/modules/reports/period';

const today = '2026-03-31';

describe('the period of a report', () => {
  it('covers whole months and quarters', () => {
    expect(presetPeriod('this_month', today)).toEqual({ from: '2026-03-01', to: '2026-03-31' });
    expect(presetPeriod('last_month', today)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(presetPeriod('this_quarter', today)).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(presetPeriod('last_quarter', today)).toEqual({ from: '2025-10-01', to: '2025-12-31' });
    expect(presetPeriod('last_12_months', today)).toEqual({ from: '2025-04-01', to: '2026-03-31' });
    expect(presetOf({ from: '2026-02-01', to: '2026-02-28' }, today)).toBe('last_month');
  });

  it.each([
    ['9998-01-01', '9999-12-31'],
    ['0001-01-01', '0009-01-01'],
    ['2020-01-01', '2031-01-01'],
    ['2026-02-01', '2026-01-01'],
    ['2026-02-31', '2026-03-01']
  ])('falls back to twelve months for %s to %s', (from, to) => {
    const period = readPeriod({ from, to }, today);
    expect(period).toEqual(presetPeriod('last_12_months', today));
    expect(monthsBetween(period.from, period.to)).toBe(11);
  });

  it('knows real days of this era only', () => {
    expect(isDay('2028-02-29')).toBe(true);
    expect(isDay('2026-02-29')).toBe(false);
    expect(isDay('9999-12-31')).toBe(false);
  });
});
