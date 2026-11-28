const integer = new Intl.NumberFormat('en-US');

export const formatCount = (count: number) => integer.format(count);

/** Whole milliseconds, with one decimal under 10 ms so tiny pages don't read "0 ms". */
export const formatDuration = (ms: number) => (ms < 10 ? ms.toFixed(1) : integer.format(Math.round(ms)));

/** Kilobytes (1,024 bytes), whole. */
export const formatKilobytes = (bytes: number) => integer.format(Math.round(bytes / 1024));
