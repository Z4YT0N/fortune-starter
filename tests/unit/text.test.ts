import { describe, expect, it } from 'vitest';
import { cleanText, isolateNumbers, normalizeEmail, normalizeNumber } from '@/lib/text';
import { addDays, formatDateTime, formatDay, monthStart, todayIn } from '@/lib/dates';

describe('text people type', () => {
  it('understands Arabic digits and separators', () => {
    expect(normalizeNumber(' ١٬٢٣٤٫٥٠ ')).toBe('1234.50');
    expect(normalizeNumber('۱۲۳')).toBe('123');
  });
  it('drops invisible direction marks', () => {
    expect(cleanText('\u200F+966 50\u202C ')).toBe('+966 50');
    expect(normalizeEmail(' \u202AOwner@Example.COM\u202C ')).toBe('owner@example.com');
  });
  it('protects sizes from being reversed', () => {
    expect(isolateNumbers('لوح 180×120')).toBe('لوح \u2066180×120\u2069');
    expect(isolateNumbers('مكتب 160 سم')).toBe('مكتب 160 سم');
  });
});

describe('calendar days', () => {
  it('uses the organisation time zone, not the server one', () => {
    const lateEvening = new Date('2026-03-31T21:30:00Z');
    expect(todayIn('Asia/Riyadh', lateEvening)).toBe('2026-04-01');
    expect(todayIn('America/New_York', lateEvening)).toBe('2026-03-31');
    expect(formatDateTime(lateEvening, 'Asia/Riyadh')).toBe('01/04/2026 00:30');
  });
  it('moves by days and months without drifting', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthStart('2026-01-31', 1)).toBe('2026-02-01');
    expect(monthStart('2026-01-31', -1)).toBe('2025-12-01');
    expect(formatDay('2026-03-31')).toBe('31/03/2026');
  });
});
