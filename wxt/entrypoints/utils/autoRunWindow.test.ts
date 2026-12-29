import { describe, it, expect } from 'vitest';
import {
    isAllDayAutoRunWindow,
    isAutoRunWindowValid,
    isWithinAutoRunWindow,
    nextAutoRunWindowStart,
    parseTimeOfDay,
} from './autoRunWindow';

function at(hours: number, minutes: number, day = 24): Date {
    return new Date(2026, 11, day, hours, minutes, 0, 0);
}

describe('parseTimeOfDay', () => {
    it('reads HH:MM and H:MM in local wall-clock minutes', () => {
        expect(parseTimeOfDay('08:30')).toBe(510);
        expect(parseTimeOfDay('8:05')).toBe(485);
        expect(parseTimeOfDay('23:59')).toBe(1439);
    });

    it('falls back for missing, malformed or out-of-range values', () => {
        expect(parseTimeOfDay(undefined, '17:00')).toBe(1020);
        expect(parseTimeOfDay('', '17:00')).toBe(1020);
        expect(parseTimeOfDay('not a time', '17:00')).toBe(1020);
        expect(parseTimeOfDay('24:00', '17:00')).toBe(1020);
        expect(parseTimeOfDay('12:60', '17:00')).toBe(1020);
    });
});

describe('auto-run window validity', () => {
    it('treats 00:00 to 00:00 as the all-day default', () => {
        expect(isAllDayAutoRunWindow('00:00', '00:00')).toBe(true);
        expect(isAutoRunWindowValid('00:00', '00:00')).toBe(true);
    });

    it('accepts a normal same-day window', () => {
        expect(isAutoRunWindowValid('08:00', '17:00')).toBe(true);
        expect(isAutoRunWindowValid('00:00', '23:59')).toBe(true);
    });

    it('rejects an end before the start and equal non-zero times', () => {
        expect(isAutoRunWindowValid('17:00', '08:00')).toBe(false);
        expect(isAutoRunWindowValid('08:00', '08:00')).toBe(false);
    });
});

describe('isWithinAutoRunWindow', () => {
    it('allows any time for the all-day default', () => {
        expect(isWithinAutoRunWindow(at(0, 0), '00:00', '00:00')).toBe(true);
        expect(isWithinAutoRunWindow(at(23, 59), '00:00', '00:00')).toBe(true);
    });

    it('includes the start and excludes the end', () => {
        expect(isWithinAutoRunWindow(at(7, 59), '08:00', '17:00')).toBe(false);
        expect(isWithinAutoRunWindow(at(8, 0), '08:00', '17:00')).toBe(true);
        expect(isWithinAutoRunWindow(at(12, 0), '08:00', '17:00')).toBe(true);
        expect(isWithinAutoRunWindow(at(16, 59), '08:00', '17:00')).toBe(true);
        expect(isWithinAutoRunWindow(at(17, 0), '08:00', '17:00')).toBe(false);
    });

    it('never runs for an invalid window', () => {
        expect(isWithinAutoRunWindow(at(12, 0), '17:00', '08:00')).toBe(false);
        expect(isWithinAutoRunWindow(at(8, 0), '08:00', '08:00')).toBe(false);
    });
});

describe('nextAutoRunWindowStart', () => {
    it('returns no special start for an all-day or invalid window', () => {
        expect(nextAutoRunWindowStart(at(12, 0), '00:00', '00:00')).toBeNull();
        expect(nextAutoRunWindowStart(at(12, 0), '17:00', '08:00')).toBeNull();
    });

    it('returns today when the window opens later today', () => {
        expect(nextAutoRunWindowStart(at(7, 30), '08:00', '17:00')).toEqual(at(8, 0));
    });

    it('returns tomorrow once the start time has passed', () => {
        expect(nextAutoRunWindowStart(at(8, 0), '08:00', '17:00')).toEqual(at(8, 0, 25));
        expect(nextAutoRunWindowStart(at(16, 0), '08:00', '17:00')).toEqual(at(8, 0, 25));
    });
});
