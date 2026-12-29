// Time-of-day helpers for the optional auto-run window. All times are local.
// 00:00 to 00:00 means "any time", which keeps the default behavior for
// existing installs that do not have the setting yet.

const ALL_DAY = 0;

function parseTime(value: string | null | undefined): number | null {
    if (!value) return null;
    const match = /^(\d{1,2}):(\d{2})$/.exec(value);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
}

export function parseTimeOfDay(value: string | null | undefined, fallback = '00:00'): number {
    const parsed = parseTime(value);
    if (parsed !== null) return parsed;
    return parseTime(fallback) ?? ALL_DAY;
}

export function isAllDayAutoRunWindow(start: string, end: string): boolean {
    return parseTimeOfDay(start) === ALL_DAY && parseTimeOfDay(end) === ALL_DAY;
}

// Equal non-zero times are rejected: only 00:00-00:00 has the special "all day"
// meaning. That keeps the UI warning simple and avoids an accidental empty window.
export function isAutoRunWindowValid(start: string, end: string): boolean {
    if (isAllDayAutoRunWindow(start, end)) return true;
    return parseTimeOfDay(start) < parseTimeOfDay(end);
}

export function isWithinAutoRunWindow(now: Date, start: string, end: string): boolean {
    if (isAllDayAutoRunWindow(start, end)) return true;
    if (!isAutoRunWindowValid(start, end)) return false;
    const current = now.getHours() * 60 + now.getMinutes();
    return current >= parseTimeOfDay(start) && current < parseTimeOfDay(end);
}

// The next time the window opens, used to align the periodic daily check with
// the start of the window. All-day and invalid windows have no start-specific
// alarm; the caller falls back to the regular periodic check or disables it.
export function nextAutoRunWindowStart(now: Date, start: string, end: string): Date | null {
    if (!isAutoRunWindowValid(start, end)) return null;
    const startMinutes = parseTimeOfDay(start);
    if (startMinutes === ALL_DAY) return null;
    const next = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        Math.floor(startMinutes / 60),
        startMinutes % 60,
        0,
        0,
    );
    if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
    return next;
}
