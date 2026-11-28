/** Minutes east of UTC for a time zone at a given instant (e.g. New York in July → -240). */
function tzOffsetMinutes(tz: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - Math.floor(utcMs / 60000) * 60000) / 60000);
}

/** UTC timestamp for a local wall-clock time (minutes after midnight) on a date in a time zone. */
function localToUtc(dateIso: string, minutes: number, tz: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  // two passes settle DST edges
  let utc = guess - tzOffsetMinutes(tz, guess) * 60000;
  utc = guess - tzOffsetMinutes(tz, utc) * 60000;
  return utc;
}

/**
 * Block time from local departure/arrival clock times and the two airports' time zones.
 * The arrival date isn't logged, so it picks the first arrival that lands 15 min – 22 h after departure.
 */
export function blockMinutes(dateIso: string, departMin: number, arriveMin: number, fromTz?: string, toTz?: string): number | null {
  if (!fromTz || !toTz) return null;
  try {
    const dep = localToUtc(dateIso, departMin, fromTz);
    for (let dayShift = -1; dayShift <= 2; dayShift++) {
      const arr = localToUtc(dateIso, arriveMin + dayShift * 1440, toTz);
      const mins = Math.round((arr - dep) / 60000);
      if (mins >= 15 && mins <= 22 * 60) return mins;
    }
  } catch {
    // unknown time zone name
  }
  return null;
}
