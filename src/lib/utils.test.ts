import { describe, expect, it } from 'vitest';
import { formatAxisDollars, formatDollars, toLocalDateString, toLocalMonthString } from './utils';

describe('local date helpers', () => {
    it('uses the local calendar date, not the UTC one', () => {
        // 8am local on 1 November: in Australia this is still 31 October in UTC.
        const earlyMorning = new Date(2026, 10, 1, 8, 0, 0);
        expect(toLocalDateString(earlyMorning)).toBe('2026-11-01');
        expect(toLocalMonthString(earlyMorning)).toBe('2026-11');
    });

    it('handles late evening and zero-pads', () => {
        const lateEvening = new Date(2026, 0, 5, 23, 59, 59);
        expect(toLocalDateString(lateEvening)).toBe('2026-01-05');
        expect(toLocalMonthString(lateEvening)).toBe('2026-01');
    });
});

describe('dollar amounts in reports', () => {
    it('groups thousands and puts the sign before the symbol', () => {
        expect(formatDollars(39000, 'AUD', { whole: true })).toBe('$39,000');
        expect(formatDollars(10091.4, 'AUD', { whole: true, showSign: true })).toBe('+$10,091');
        expect(formatDollars(-1234.5, 'AUD', { showSign: true })).toBe('-$1,234.50');
        expect(formatDollars(-0.2, 'AUD', { whole: true })).toBe('$0');
    });

    it('shortens axis labels', () => {
        expect([0, 500, 1500, 40000].map(v => formatAxisDollars(v, 'AUD'))).toEqual(['$0', '$500', '$1.5K', '$40K']);
    });
});
