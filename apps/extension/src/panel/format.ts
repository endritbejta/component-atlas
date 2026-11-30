const integer = new Intl.NumberFormat('en-US');

export const formatCount = (count: number) => integer.format(count);

/** Whole milliseconds, with one decimal under 10 ms so tiny pages don't read "0 ms". */
export const formatDuration = (ms: number) => (ms < 10 ? ms.toFixed(1) : integer.format(Math.round(ms)));

/** Kilobytes (1,024 bytes), whole. */
export const formatKilobytes = (bytes: number) => integer.format(Math.round(bytes / 1024));

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** A scan's time in the user's locale: `29 Nov 2026, 10:15`. */
export const formatTime = (epochMs: number) => dateTime.format(epochMs);
